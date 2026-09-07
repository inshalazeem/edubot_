from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, Enum
from sqlalchemy.orm import declarative_base, relationship
from datetime import datetime
import enum

Base = declarative_base()

class RoleEnum(str, enum.Enum):
    student = "student"
    teacher = "teacher"
    admin = "admin"

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    role = Column(String, nullable=False) # 'student', 'teacher', 'admin'
    teacher_id = Column(Integer, ForeignKey("users.id"), nullable=True) # DEPRECATED: use teacher_student_link
    
    # Relationship to chat messages
    messages = relationship("ChatMessage", back_populates="user")

class TeacherStudentLink(Base):
    __tablename__ = "teacher_student_link"
    teacher_id = Column(Integer, ForeignKey("users.id"), primary_key=True)
    student_id = Column(Integer, ForeignKey("users.id"), primary_key=True)

class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    role = Column(String, nullable=False) # 'user' or 'model'
    content = Column(Text, nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow)
    
    user = relationship("User", back_populates="messages")

class Assessment(Base):
    __tablename__ = "assessments"
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    type = Column(String, nullable=False) # "MCQ" or "PDF"
    teacher_id = Column(Integer, ForeignKey("users.id"))
    
    # For PDF type
    question_pdf_filename = Column(String, nullable=True)
    answer_key_pdf_filename = Column(String, nullable=True)
    
    # Relationships
    questions = relationship("MCQQuestion", back_populates="assessment", cascade="all, delete-orphan")
    attempts = relationship("AssessmentAttempt", back_populates="assessment", cascade="all, delete-orphan")

class MCQQuestion(Base):
    __tablename__ = "mcq_questions"
    id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"))
    question_text = Column(String, nullable=False)
    option_a = Column(String, nullable=False)
    option_b = Column(String, nullable=False)
    option_c = Column(String, nullable=False)
    option_d = Column(String, nullable=False)
    correct_option = Column(String, nullable=False) # "A", "B", "C", "D"
    
    assessment = relationship("Assessment", back_populates="questions")

class AssessmentAttempt(Base):
    __tablename__ = "assessment_attempts"
    id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"))
    student_id = Column(Integer, ForeignKey("users.id"))
    
    # Scoring
    score = Column(Integer, nullable=True) 
    total = Column(Integer, nullable=True)
    
    student_answers_text = Column(Text, nullable=True)
    feedback_report = Column(Text, nullable=True)
    timestamp = Column(DateTime, default=datetime.utcnow)
    
    assessment = relationship("Assessment", back_populates="attempts")
    student = relationship("User")

class Subject(Base):
    __tablename__ = "subjects"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    filename = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
class TestSummary(Base):
    __tablename__ = "test_summaries"
    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("users.id"))
    subject = Column(String, nullable=False)
    score = Column(String, nullable=True)
    teacher_summary = Column(Text, nullable=True)
    chat_log = Column(Text, nullable=True)
    correct_answers = Column(Text, nullable=True)
    wrong_answers = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    student = relationship("User")
