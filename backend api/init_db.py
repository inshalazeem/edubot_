from database import init_db, SessionLocal
from models import User, RoleEnum
import bcrypt

def get_password_hash(password):
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def seed_db():
    init_db()
    db = SessionLocal()
    
    # Check if admin exists
    admin = db.query(User).filter(User.username == "admin").first()
    if not admin:
        print("Creating default admin user...")
        admin_user = User(
            username="admin",
            password_hash=get_password_hash("admin123"),
            role=RoleEnum.admin.value
        )
        db.add(admin_user)
        
        # Add a test teacher and student
        teacher_user = User(
            username="teacher",
            password_hash=get_password_hash("teacher123"),
            role=RoleEnum.teacher.value
        )
        db.add(teacher_user)
        
        student_user = User(
            username="student",
            password_hash=get_password_hash("student123"),
            role=RoleEnum.student.value
        )
        db.add(student_user)
        
        db.commit()
        print("Database initialized with default users (admin, teacher, student).")
    else:
        print("Database already initialized.")
    db.close()

if __name__ == "__main__":
    seed_db()
