from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List
import os
from chatbot import get_chat_response

app = FastAPI(title="Educational Chatbot API")

# Configure CORS (still good practice)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], 
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

class Message(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    messages: List[Message]

@app.post("/api/chat")
async def chat_endpoint(request: ChatRequest):
    messages_dict = [{"role": msg.role, "content": msg.content} for msg in request.messages]
    
    try:
        reply = get_chat_response(messages_dict)
        return {"reply": reply}
    except Exception as e:
        return {"error": str(e)}
class LoginRequest(BaseModel):
    username: str
    password: str

@app.post("/api/login")
def login(request: LoginRequest):
    # Simple hardcoded check for educational purposes
    if request.username == "student" and request.password == "password123":
        return {"success": True, "message": "Login successful"}
    
    return {"success": False, "message": "Invalid username or password"}

# Serve the static files (frontend)
frontend_path = os.path.join(os.path.dirname(__file__), "..", "frontend app")
app.mount("/", StaticFiles(directory=frontend_path, html=True), name="static")