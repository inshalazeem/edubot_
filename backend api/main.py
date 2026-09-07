from fastapi import FastAPI, Depends, HTTPException, status, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pydantic import BaseModel
from typing import List
import os
from sqlalchemy.orm import Session
import jwt
import bcrypt
from datetime import datetime, timedelta

from chatbot import get_chat_response
from database import get_db, init_db
from models import Base, User, ChatMessage, RoleEnum, Assessment, MCQQuestion, AssessmentAttempt, Subject, TestSummary, TeacherStudentLink

SECRET_KEY = "super-secret-edubot-key"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 # 1 day

app = FastAPI(title="EduBot API")

@app.exception_handler(HTTPException)
async def custom_http_exception_handler(request: Request, exc: HTTPException):
    # This ensures even cached older versions of the frontend JS that only check for `data.error`
    # will gracefully display the error in the chatbox instead of vanishing silently.
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": exc.detail, "detail": exc.detail},
    )

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"error": str(exc), "detail": str(exc)},
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], 
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/login")

def verify_password(plain_password, hashed_password):
    return bcrypt.checkpw(plain_password.encode('utf-8'), hashed_password.encode('utf-8'))

def create_access_token(data: dict, expires_delta: timedelta | None = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    
    user = db.query(User).filter(User.username == username).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return user

def get_current_teacher(user: User = Depends(get_current_user)):
    if user.role != RoleEnum.teacher.value and user.role != RoleEnum.admin.value:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")
    return user

def get_current_admin(user: User = Depends(get_current_user)):
    if user.role != RoleEnum.admin.value:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")
    return user

class LoginRequest(BaseModel):
    username: str
    password: str

@app.post("/api/login")
def login(request: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == request.username).first()
    if not user or not verify_password(request.password, user.password_hash):
        return {"success": False, "message": "Invalid username or password"}
        
    access_token = create_access_token(
        data={"sub": user.username, "role": user.role},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    return {"success": True, "token": access_token, "role": user.role}

from typing import Optional

class Message(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    messages: List[Message]
    subject_filename: Optional[str] = None

@app.post("/api/chat")
async def chat_endpoint(request: ChatRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    messages_dict = [{"role": msg.role, "content": msg.content} for msg in request.messages]
    
    try:
        reply = get_chat_response(messages_dict, request.subject_filename)
        
        # Check for test report tag
        import re, json
        report_match = re.search(r'\[TEST_REPORT:\s*(\{.*?\})\s*\]', reply, re.DOTALL)
        if report_match:
            try:
                report_data = json.loads(report_match.group(1))
                # Find the start of the quiz by going backwards
                start_idx = 0
                for i in range(len(messages_dict) - 1, -1, -1):
                    content_lower = messages_dict[i]['content'].lower()
                    if "quiz" in content_lower or "test" in content_lower:
                        start_idx = i
                        # Include the AI's prompt if it asked for the test
                        if messages_dict[i]['role'] == 'model' and i > 0:
                            start_idx = i - 1
                        elif messages_dict[i]['role'] == 'user':
                            start_idx = i
                        break
                
                log_messages = messages_dict[start_idx:]
                log_text = "\n\n".join([f"**{m['role'].capitalize()}**: {m['content']}" for m in log_messages])
                # Also append the AI's final graded response (without the secret tag)
                clean_reply = reply.replace(report_match.group(0), "").strip()
                log_text += f"\n\n**Model**: {clean_reply}"
                
                # Parse correct and wrong answers (could be lists or strings)
                def parse_answers(val):
                    if not val: return ""
                    if isinstance(val, list): return "\n".join(f"- {v}" for v in val)
                    return str(val)

                test_summary = TestSummary(
                    student_id=current_user.id,
                    subject=request.subject_filename or "General",
                    score=report_data.get("score", ""),
                    teacher_summary=report_data.get("weakness_summary", ""),
                    chat_log=log_text,
                    correct_answers=parse_answers(report_data.get("correct_answers", "")),
                    wrong_answers=parse_answers(report_data.get("wrong_answers", ""))
                )
                db.add(test_summary)
                # Remove the tag from the reply shown to the student
                reply = reply.replace(report_match.group(0), "").strip()
            except json.JSONDecodeError:
                print("Failed to parse TEST_REPORT JSON")

        # Log the conversation in DB
        if request.messages:
            last_msg = request.messages[-1]
            db.add(ChatMessage(user_id=current_user.id, role=last_msg.role, content=last_msg.content))
        
        db.add(ChatMessage(user_id=current_user.id, role="model", content=reply))
        db.commit()
        
        return {"reply": reply}
    except Exception as e:
        return {"error": str(e)}

@app.get("/api/teacher/students")
def get_students(current_user: User = Depends(get_current_teacher), db: Session = Depends(get_db)):
    # Admin sees all
    if current_user.role == RoleEnum.admin.value:
        students = db.query(User).filter(User.role == RoleEnum.student.value).all()
    else:
        students = db.query(User).join(TeacherStudentLink, User.id == TeacherStudentLink.student_id).filter(
            User.role == RoleEnum.student.value,
            TeacherStudentLink.teacher_id == current_user.id
        ).all()
    return [{"id": s.id, "username": s.username} for s in students]

@app.get("/api/teacher/student/{student_id}/activity")
def get_student_activity(student_id: int, current_user: User = Depends(get_current_teacher), db: Session = Depends(get_db)):
    if current_user.role != RoleEnum.admin.value:
        link = db.query(TeacherStudentLink).filter(TeacherStudentLink.student_id == student_id, TeacherStudentLink.teacher_id == current_user.id).first()
        if not link:
            raise HTTPException(status_code=403, detail="Not authorized to view this student")
            
    logs = db.query(ChatMessage).filter(ChatMessage.user_id == student_id).order_by(ChatMessage.timestamp.desc()).limit(50).all()
    return [{"role": msg.role, "content": msg.content, "timestamp": msg.timestamp} for msg in logs]

from google import genai



@app.get("/api/teacher/test-summaries")
def get_test_summaries(current_user: User = Depends(get_current_teacher), db: Session = Depends(get_db)):
    if current_user.role == RoleEnum.admin.value:
        summaries = db.query(TestSummary).order_by(TestSummary.created_at.desc()).all()
    else:
        summaries = db.query(TestSummary).join(User).join(TeacherStudentLink, User.id == TeacherStudentLink.student_id).filter(
            TeacherStudentLink.teacher_id == current_user.id
        ).order_by(TestSummary.created_at.desc()).all()
    results = []
    for s in summaries:
        results.append({
            "id": s.id,
            "student_id": s.student_id,
            "student_name": s.student.username if s.student else "Unknown",
            "subject": s.subject,
            "score": s.score,
            "teacher_summary": s.teacher_summary,
            "chat_log": s.chat_log,
            "correct_answers": s.correct_answers,
            "wrong_answers": s.wrong_answers,
            "created_at": s.created_at.isoformat()
        })
    return results

class NewUserRequest(BaseModel):
    username: str
    password: str
    role: str

@app.post("/api/admin/users")
def create_user(req: NewUserRequest, current_user: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    if db.query(User).filter(User.username == req.username).first():
        raise HTTPException(status_code=400, detail="Username already registered")
    
    hashed = bcrypt.hashpw(req.password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
    user = User(username=req.username, password_hash=hashed, role=req.role)
    db.add(user)
    db.commit()
    return {"success": True}

@app.get("/api/admin/all-users")
def get_all_users(current_user: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    users = db.query(User).all()
    return [{"id": u.id, "username": u.username, "role": u.role} for u in users]

class UpdateUserRequest(BaseModel):
    username: str
    password: str | None = None
    role: str | None = None

@app.put("/api/admin/users/{user_id}")
def update_user(user_id: int, req: UpdateUserRequest, current_user: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    # Check if username is taken by someone else
    existing = db.query(User).filter(User.username == req.username, User.id != user_id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Username already taken")
        
    user.username = req.username
    if req.password and len(req.password.strip()) > 0:
        user.password_hash = bcrypt.hashpw(req.password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
    if req.role and req.role in [RoleEnum.student.value, RoleEnum.teacher.value, RoleEnum.admin.value]:
        user.role = req.role
        
    db.commit()
    return {"success": True}

@app.get("/api/admin/teachers")
def admin_get_teachers(current_user: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    teachers = db.query(User).filter(User.role == RoleEnum.teacher.value).all()
    return [{"id": t.id, "username": t.username} for t in teachers]

@app.get("/api/admin/students")
def admin_get_students(current_user: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    students = db.query(User).filter(User.role == RoleEnum.student.value).all()
    links = db.query(TeacherStudentLink).all()
    
    result = []
    for s in students:
        t_ids = [link.teacher_id for link in links if link.student_id == s.id]
        result.append({"id": s.id, "username": s.username, "teacher_ids": t_ids})
        
    return result

class AssignStudentsRequest(BaseModel):
    teacher_id: int
    student_ids: list[int]

@app.post("/api/admin/assign-students")
def admin_assign_students(req: AssignStudentsRequest, current_user: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    teacher = db.query(User).filter(User.id == req.teacher_id, User.role == RoleEnum.teacher.value).first()
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found")
        
    # Unassign any students currently assigned to this teacher
    db.query(TeacherStudentLink).filter(TeacherStudentLink.teacher_id == teacher.id).delete()
        
    # Assign new students
    if req.student_ids:
        new_students = db.query(User).filter(User.id.in_(req.student_ids), User.role == RoleEnum.student.value).all()
        for s in new_students:
            db.add(TeacherStudentLink(teacher_id=teacher.id, student_id=s.id))
            
    db.commit()
    return {"msg": "Students assigned successfully"}

from fastapi import UploadFile, File, Form, BackgroundTasks
import shutil
import time
from langchain_community.document_loaders import PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_chroma import Chroma
from langchain_huggingface import HuggingFaceEmbeddings

def process_subject_pdf(file_path: str):
    file_path = os.path.abspath(file_path)
    print(f"Processing PDF for subject: {file_path}")
    loader = PyPDFLoader(file_path)
    docs = loader.load()
    
    text_splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200, length_function=len)
    chunks = text_splitter.split_documents(docs)
    
    embeddings = HuggingFaceEmbeddings(model_name="all-MiniLM-L6-v2")
    vector_db = Chroma(persist_directory="./chroma_db_local", embedding_function=embeddings)
    
    batch_size = 50 # Local embeddings can handle larger batches safely
    for i in range(0, len(chunks), batch_size):
        batch = chunks[i:i+batch_size]
        try:
            vector_db.add_documents(batch)
        except Exception as e:
            print(f"Error embedding: {e}")
            return
    print("Subject PDF successfully embedded locally.")

def remove_subject_vectors(file_path: str):
    file_path = os.path.abspath(file_path)
    try:
        embeddings = HuggingFaceEmbeddings(model_name="all-MiniLM-L6-v2")
        vector_db = Chroma(persist_directory="./chroma_db_local", embedding_function=embeddings)
        # Delete by source metadata
        vector_db._collection.delete(where={"source": file_path})
        print(f"Deleted vectors for {file_path}")
    except Exception as e:
        print(f"Failed to delete vectors: {e}")

@app.get("/api/admin/subjects")
def get_subjects(current_user: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    subjects = db.query(Subject).all()
    return [{"id": s.id, "name": s.name, "filename": s.filename, "created_at": s.created_at} for s in subjects]

@app.get("/api/student/subjects")
def get_student_subjects(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subjects = db.query(Subject).all()
    return [{"id": s.id, "name": s.name, "filename": s.filename} for s in subjects]

@app.post("/api/admin/subject")
async def create_subject(
    background_tasks: BackgroundTasks,
    name: str = Form(...), 
    file: UploadFile = File(...), 
    current_user: User = Depends(get_current_admin), 
    db: Session = Depends(get_db)
):
    file_path = os.path.join(os.path.dirname(__file__), "data", file.filename)
    
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    subject = Subject(name=name, filename=file.filename)
    db.add(subject)
    db.commit()
    db.refresh(subject)
    
    background_tasks.add_task(process_subject_pdf, file_path)
    return {"success": True, "message": "Subject added and processing started.", "subject_id": subject.id}

@app.put("/api/admin/subject/{subject_id}")
async def update_subject(
    subject_id: int,
    background_tasks: BackgroundTasks,
    name: str = Form(...),
    file: UploadFile = File(None),
    current_user: User = Depends(get_current_admin),
    db: Session = Depends(get_db)
):
    subject = db.query(Subject).filter(Subject.id == subject_id).first()
    if not subject:
        raise HTTPException(status_code=404, detail="Subject not found")
        
    subject.name = name
    
    if file:
        old_file_path = os.path.join(os.path.dirname(__file__), "data", subject.filename)
        remove_subject_vectors(old_file_path)
        if os.path.exists(old_file_path):
            os.remove(old_file_path)
            
        new_file_path = os.path.join(os.path.dirname(__file__), "data", file.filename)
        with open(new_file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        subject.filename = file.filename
        background_tasks.add_task(process_subject_pdf, new_file_path)
        
    db.commit()
    return {"success": True, "message": "Subject updated."}

@app.delete("/api/admin/subject/{subject_id}")
def delete_subject(subject_id: int, current_user: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    subject = db.query(Subject).filter(Subject.id == subject_id).first()
    if not subject:
        raise HTTPException(status_code=404, detail="Subject not found")
        
    file_path = os.path.join(os.path.dirname(__file__), "data", subject.filename)
    remove_subject_vectors(file_path)
    if os.path.exists(file_path):
        os.remove(file_path)
        
    db.delete(subject)
    db.commit()
    return {"success": True, "message": "Subject deleted."}


from fastapi import Form
from typing import Optional

class MCQData(BaseModel):
    question_text: str
    option_a: str
    option_b: str
    option_c: str
    option_d: str
    correct_option: str

class MCQAssessmentRequest(BaseModel):
    title: str
    questions: List[MCQData]

@app.post("/api/teacher/assessment/mcq")
def create_mcq_assessment(req: MCQAssessmentRequest, current_user: User = Depends(get_current_teacher), db: Session = Depends(get_db)):
    new_assessment = Assessment(title=req.title, type="MCQ", teacher_id=current_user.id)
    db.add(new_assessment)
    db.commit()
    db.refresh(new_assessment)
    
    for q in req.questions:
        db.add(MCQQuestion(
            assessment_id=new_assessment.id,
            question_text=q.question_text,
            option_a=q.option_a,
            option_b=q.option_b,
            option_c=q.option_c,
            option_d=q.option_d,
            correct_option=q.correct_option
        ))
    db.commit()
    return {"success": True, "assessment_id": new_assessment.id}

@app.post("/api/teacher/assessment/pdf")
async def create_pdf_assessment(
    title: str = Form(...),
    question_paper: UploadFile = File(...),
    answer_key: UploadFile = File(...),
    current_user: User = Depends(get_current_teacher), 
    db: Session = Depends(get_db)
):
    upload_dir = os.path.join(os.path.dirname(__file__), "uploads")
    os.makedirs(upload_dir, exist_ok=True)
    
    qp_filename = f"q_{datetime.utcnow().timestamp()}_{question_paper.filename}"
    ak_filename = f"a_{datetime.utcnow().timestamp()}_{answer_key.filename}"
    
    with open(os.path.join(upload_dir, qp_filename), "wb") as buffer:
        shutil.copyfileobj(question_paper.file, buffer)
        
    with open(os.path.join(upload_dir, ak_filename), "wb") as buffer:
        shutil.copyfileobj(answer_key.file, buffer)
        
    new_assessment = Assessment(
        title=title, 
        type="PDF", 
        teacher_id=current_user.id,
        question_pdf_filename=qp_filename,
        answer_key_pdf_filename=ak_filename
    )
    db.add(new_assessment)
    db.commit()
    return {"success": True}

@app.get("/api/assessments")
def get_assessments(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assessments = db.query(Assessment).all()
    res = []
    for a in assessments:
        # Check if student has already attempted it
        attempt = db.query(AssessmentAttempt).filter(
            AssessmentAttempt.assessment_id == a.id,
            AssessmentAttempt.student_id == current_user.id
        ).first() if current_user.role == "student" else None
        
        res.append({
            "id": a.id,
            "title": a.title,
            "type": a.type,
            "teacher_id": a.teacher_id,
            "has_attempted": attempt is not None,
            "score": attempt.score if attempt else None,
            "total": attempt.total if attempt else None
        })
    return res

@app.get("/api/assessment/{id}")
def get_assessment(id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    a = db.query(Assessment).filter(Assessment.id == id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Assessment not found")
        
    res = {
        "id": a.id,
        "title": a.title,
        "type": a.type
    }
    
    if a.type == "MCQ":
        questions = db.query(MCQQuestion).filter(MCQQuestion.assessment_id == a.id).all()
        res["questions"] = []
        for q in questions:
            q_data = {
                "id": q.id,
                "question_text": q.question_text,
                "option_a": q.option_a,
                "option_b": q.option_b,
                "option_c": q.option_c,
                "option_d": q.option_d
            }
            # Only include correct_option if teacher/admin
            if current_user.role != "student":
                q_data["correct_option"] = q.correct_option
            res["questions"].append(q_data)
            
    elif a.type == "PDF":
        res["question_pdf_url"] = f"/uploads/{a.question_pdf_filename}"
        if current_user.role != "student":
            res["answer_key_pdf_url"] = f"/uploads/{a.answer_key_pdf_filename}"
            
    return res

class MCQSubmitRequest(BaseModel):
    answers: dict # {question_id: selected_option}

@app.post("/api/student/assessment/{id}/submit_mcq")
def submit_mcq(id: int, req: MCQSubmitRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="Only students can submit")
        
    a = db.query(Assessment).filter(Assessment.id == id).first()
    if not a or a.type != "MCQ":
        raise HTTPException(status_code=400, detail="Invalid assessment")
        
    existing = db.query(AssessmentAttempt).filter(AssessmentAttempt.assessment_id == id, AssessmentAttempt.student_id == current_user.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Already attempted")
        
    questions = db.query(MCQQuestion).filter(MCQQuestion.assessment_id == id).all()
    score = 0
    total = len(questions)
    
    feedback_lines = []
    
    for q in questions:
        selected = req.answers.get(str(q.id))
        if selected == q.correct_option:
            score += 1
            feedback_lines.append(f"Q: {q.question_text}\nYour answer: {selected} ✅ Correct")
        else:
            feedback_lines.append(f"Q: {q.question_text}\nYour answer: {selected} ❌ Incorrect. Correct answer is {q.correct_option}")
            
    attempt = AssessmentAttempt(
        assessment_id=id,
        student_id=current_user.id,
        score=score,
        total=total,
        student_answers_text=str(req.answers),
        feedback_report="\n\n".join(feedback_lines)
    )
    db.add(attempt)
    db.commit()
    
    return {"success": True, "score": score, "total": total}

class PDFSubmitRequest(BaseModel):
    student_answers_text: str

from langchain_community.document_loaders import PyPDFLoader

def extract_text_from_pdf(filepath):
    try:
        loader = PyPDFLoader(filepath)
        docs = loader.load()
        return "\n".join([doc.page_content for doc in docs])
    except:
        return "Could not read PDF text."

@app.post("/api/student/assessment/{id}/submit_pdf")
def submit_pdf(id: int, req: PDFSubmitRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="Only students can submit")
        
    a = db.query(Assessment).filter(Assessment.id == id).first()
    if not a or a.type != "PDF":
        raise HTTPException(status_code=400, detail="Invalid assessment")
        
    existing = db.query(AssessmentAttempt).filter(AssessmentAttempt.assessment_id == id, AssessmentAttempt.student_id == current_user.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Already attempted")
        
    # Read Answer Key PDF
    ak_path = os.path.join(os.path.dirname(__file__), "uploads", a.answer_key_pdf_filename)
    qp_path = os.path.join(os.path.dirname(__file__), "uploads", a.question_pdf_filename)
    
    ak_text = extract_text_from_pdf(ak_path)
    qp_text = extract_text_from_pdf(qp_path)
    
    # Call Gemini to Grade
    prompt = f"""You are an automated grading assistant for an educational platform.
You are given the Question Paper text, the Answer Key text, and the Student's Answers.
Your task is to grade the student's answers. 

Question Paper:
{qp_text[:2000]}

Answer Key:
{ak_text[:2000]}

Student Answers:
{req.student_answers_text}

Provide your feedback in this EXACT format:
SCORE: [number out of 100]
REPORT:
[Provide a detailed, encouraging report. List which questions were correct, and which were incorrect along with the correct answers.]
"""
    
    client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))
    response = client.models.generate_content(
        model='gemini-2.5-flash',
        contents=prompt
    )
    
    feedback = response.text
    score = 0
    try:
        # Extract score line: SCORE: 85
        import re
        match = re.search(r"SCORE:\s*(\d+)", feedback)
        if match:
            score = int(match.group(1))
    except:
        pass
        
    attempt = AssessmentAttempt(
        assessment_id=id,
        student_id=current_user.id,
        score=score,
        total=100,
        student_answers_text=req.student_answers_text,
        feedback_report=feedback
    )
    db.add(attempt)
    db.commit()
    
    return {"success": True, "score": score, "total": 100}

@app.get("/api/teacher/assessment/{id}/reports")
def get_assessment_reports(id: int, current_user: User = Depends(get_current_teacher), db: Session = Depends(get_db)):
    a = db.query(Assessment).filter(Assessment.id == id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Assessment not found")
        
    attempts = db.query(AssessmentAttempt).filter(AssessmentAttempt.assessment_id == id).all()
    res = []
    for attempt in attempts:
        res.append({
            "student_username": attempt.student.username,
            "score": attempt.score,
            "total": attempt.total,
            "student_answers": attempt.student_answers_text,
            "feedback": attempt.feedback_report,
            "timestamp": attempt.timestamp
        })
    return res

# Serve the static files (frontend)
frontend_path = os.path.join(os.path.dirname(__file__), "..", "frontend app")
app.mount("/", StaticFiles(directory=frontend_path, html=True), name="static")
