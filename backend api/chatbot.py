import os
from google import genai
from google.genai import types
from prompts import EDUCATOR_PROMPT
from dotenv import load_dotenv

load_dotenv()

# Initialize the client. It will automatically pick up GEMINI_API_KEY from environment variables.
client = genai.Client()

def get_chat_response(messages: list[dict]):
    """
    messages format:
    [
        {"role": "user", "content": "hello"},
        {"role": "model", "content": "Hi there! How can I help you today?"},
        ...
    ]
    """
    
    formatted_contents = []
    for msg in messages:
        # map our generic roles to gemini roles ("user" or "model")
        role = msg.get("role", "user")
        if role not in ["user", "model"]:
            role = "user"
            
        formatted_contents.append(
            types.Content(
                role=role,
                parts=[types.Part.from_text(text=msg.get("content", ""))]
            )
        )
        
    response = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=formatted_contents,
        config=types.GenerateContentConfig(
            system_instruction=EDUCATOR_PROMPT,
            temperature=0.7,
        )
    )
    
    return response.text

