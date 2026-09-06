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
from models import User, ChatMessage, RoleEnum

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

class Message(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    messages: List[Message]

@app.post("/api/chat")
async def chat_endpoint(request: ChatRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    messages_dict = [{"role": msg.role, "content": msg.content} for msg in request.messages]
    
    try:
        reply = get_chat_response(messages_dict)
        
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
    students = db.query(User).filter(User.role == RoleEnum.student.value).all()
    return [{"id": s.id, "username": s.username} for s in students]

@app.get("/api/teacher/student/{student_id}/activity")
def get_student_activity(student_id: int, current_user: User = Depends(get_current_teacher), db: Session = Depends(get_db)):
    logs = db.query(ChatMessage).filter(ChatMessage.user_id == student_id).order_by(ChatMessage.timestamp.desc()).limit(50).all()
    return [{"role": msg.role, "content": msg.content, "timestamp": msg.timestamp} for msg in logs]

from google import genai

@app.get("/api/teacher/student/{student_id}/summary")
def get_student_summary(student_id: int, current_user: User = Depends(get_current_teacher), db: Session = Depends(get_db)):
    # Fetch recent student questions
    logs = db.query(ChatMessage).filter(
        ChatMessage.user_id == student_id, 
        ChatMessage.role == 'user'
    ).order_by(ChatMessage.timestamp.desc()).limit(20).all()
    
    if not logs:
        return {"summary": "Not enough data to summarize yet."}
        
    questions = "\n".join([f"- {msg.content}" for msg in logs])
    prompt = f"You are a teacher's assistant. Based on the following recent questions asked by a student, write a short 2-3 sentence summary of what topics they are currently studying and identify any specific areas they seem to be struggling with or asking a lot of questions about.\n\nQuestions:\n{questions}"
    
    try:
        client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))
        response = client.models.generate_content(
            model='gemini-2.5-flash',
            contents=prompt
        )
        return {"summary": response.text}
    except Exception as e:
        return {"summary": "Error generating summary: " + str(e)}

class NewUserRequest(BaseModel):
    username: str
    password: str
    role: str

@app.post("/api/admin/users")
def create_user(req: NewUserRequest, current_user: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    if db.query(User).filter(User.username == req.username).first():
        raise HTTPException(status_code=400, detail="Username already registered")
        
    hashed = bcrypt.hashpw(req.password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
    new_user = User(username=req.username, password_hash=hashed, role=req.role)
    db.add(new_user)
    db.commit()
    return {"success": True}

from fastapi import UploadFile, File
import shutil

@app.post("/api/admin/upload")
async def upload_pdf(file: UploadFile = File(...), current_user: User = Depends(get_current_admin)):
    file_path = os.path.join(os.path.dirname(__file__), "data", file.filename)
    
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    
    # We could trigger add_book.py here, or we can just run it in a subprocess
    import subprocess
    # Run the ingestion script (modifying it first to accept arguments would be ideal, but for now we'll just run it)
    # We'll just run python add_book.py assuming it uses whatever is in data/
    # For a robust system, add_book.py should be refactored to take the filename.
    subprocess.Popen(["python", "add_book.py"])
    
    return {"success": True, "message": "File uploaded and processing started."}

# Serve the static files (frontend)
frontend_path = os.path.join(os.path.dirname(__file__), "..", "frontend app")
app.mount("/", StaticFiles(directory=frontend_path, html=True), name="static")