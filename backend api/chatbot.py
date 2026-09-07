import os
from google import genai
from google.genai import types
from prompts import EDUCATOR_PROMPT
from dotenv import load_dotenv
from langchain_chroma import Chroma
from langchain_huggingface import HuggingFaceEmbeddings

load_dotenv()

# Load the vector database once at startup
try:
    print("Loading vector database...")
    embeddings = HuggingFaceEmbeddings(model_name="all-MiniLM-L6-v2")
    vector_db = Chroma(persist_directory="./chroma_db_local", embedding_function=embeddings)
    print("Vector database loaded successfully.")
except Exception as e:
    print(f"Warning: Could not load vector database. {e}")
    vector_db = None

# Initialize the client. It will automatically pick up GEMINI_API_KEY from environment variables.
client = genai.Client()

def get_chat_response(messages: list[dict], subject_filename: str = None):
    """
    messages format:
    [
        {"role": "user", "content": "hello"},
        {"role": "model", "content": "Hi there! How can I help you today?"},
        ...
    ]
    """
    
    user_query = messages[-1].get("content", "")
    
    # Retrieve relevant context
    context = ""
    if vector_db:
        try:
            # If a specific subject is selected, filter by that PDF's file path
            search_kwargs = {"k": 3}
            if subject_filename:
                # The PyPDFLoader source is an absolute or relative path ending with data/filename
                # Since we don't know the exact string, ChromaDB allows basic matching or we can just hope it matches "data\\filename.pdf" or we use a `where_document` if it's text.
                # Actually, PyPDFLoader saves `source` as whatever string we passed to it.
                # In main.py we passed: os.path.join(os.path.dirname(__file__), "data", file.filename)
                # So we need to reconstruct that exact path for the `where` filter.
                file_path = os.path.join(os.path.dirname(__file__), "data", subject_filename)
                search_kwargs["filter"] = {"source": file_path}
                
            results = vector_db.similarity_search(user_query, **search_kwargs)
            context = "\n\n".join([doc.page_content for doc in results])
        except Exception as e:
            print(f"Error retrieving from vector database: {e}")
            if "429" in str(e) or "RESOURCE_EXHAUSTED" in str(e):
                return "I'm sorry, but my knowledge database is currently overloaded with too many requests (API Rate Limit). Please wait about a minute and try asking your question again!"
            return "I'm sorry, I am having trouble accessing the knowledge database right now."

    # Determine system instruction based on mode
    if subject_filename:
        # Strict mode
        system_instruction = (
            f"You are a strict expert tutor for this specific subject. "
            f"You MUST answer the user's questions based strictly on the provided syllabus context below. "
            f"If the answer to the user's question is not explicitly contained in the context, you must reply EXACTLY with: "
            f"'I cannot answer this as it is outside the scope of your provided syllabus.' "
            f"Do not use any outside knowledge.\n\nContext:\n{context}"
        )
    else:
        # General educator mode
        system_instruction = EDUCATOR_PROMPT
        if context:
            system_instruction += f"\n\nHere is relevant context from the textbook to help answer the user:\n\n{context}\n\nUse this context to guide your response."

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


