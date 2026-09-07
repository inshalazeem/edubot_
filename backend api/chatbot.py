import os
from google import genai
from google.genai import types
from prompts import EDUCATOR_PROMPT
from dotenv import load_dotenv
from langchain_chroma import Chroma
from langchain_google_genai import GoogleGenerativeAIEmbeddings

load_dotenv()

# Load the vector database once at startup
try:
    print("Loading vector database...")
    embeddings = GoogleGenerativeAIEmbeddings(model="models/text-embedding-004")
    vector_db = Chroma(persist_directory="./chroma_db_google", embedding_function=embeddings)
    print("Vector database loaded successfully.")
except Exception as e:
    print(f"Warning: Could not load vector database. {e}")
    vector_db = None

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
    
    user_query = messages[-1].get("content", "")
    
    # Retrieve relevant context from the 8th class science book
    context = ""
    if vector_db:
        try:
            results = vector_db.similarity_search(user_query, k=3)
            context = "\n\n".join([doc.page_content for doc in results])
        except Exception as e:
            print(f"Error retrieving from vector database: {e}")

    # Inject context into system instructions if found
    system_instruction = EDUCATOR_PROMPT
    if context:
        system_instruction += f"\n\nHere is relevant context from the 8th class Science textbook to help answer the user:\n\n{context}\n\nUse this context to guide your response. Remember you are talking to an 8th grader."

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
            system_instruction=system_instruction,
            temperature=0.7,
        )
    )
    
    return response.text


