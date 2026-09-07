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
    
    # Smart Context Retrieval for Follow-up Questions
    # If the user just types "simplify it" (short text), the vector DB won't find the original topic.
    # We append their previous question to the search query so the database remembers what we are talking about.
    search_query = user_query
    if len(user_query.split()) < 10 and len(messages) >= 3:
        previous_user_query = messages[-3].get("content", "")
        search_query = f"{previous_user_query} {user_query}"
    
    # Retrieve relevant context
    context = ""
    if vector_db:
        try:
            # If a specific subject is selected, filter by that PDF's file path
            search_kwargs = {"k": 3}
            if subject_filename:
                # PyPDFLoader saves `source` as the absolute path it was given.
                # Use os.path.abspath to guarantee it matches the exact string used during ingestion.
                base_dir = os.path.abspath(os.path.dirname(__file__))
                file_path = os.path.join(base_dir, "data", subject_filename)
                search_kwargs["filter"] = {"source": file_path}
                print(f"Filtering by source: {file_path}")
                
            results = vector_db.similarity_search(search_query, **search_kwargs)
            
            context_pieces = []
            for doc in results:
                # Add 1 to page number because PyPDFLoader is 0-indexed
                page_num = doc.metadata.get("page", 0) + 1
                source_file = os.path.basename(doc.metadata.get("source", ""))
                context_pieces.append(f"[Source: {source_file}, Page {page_num}]\n{doc.page_content}")
                
            context = "\n\n".join(context_pieces)
        except Exception as e:
            print(f"Error retrieving from vector database: {e}")
            if "429" in str(e) or "RESOURCE_EXHAUSTED" in str(e):
                return "I'm sorry, but my knowledge database is currently overloaded with too many requests (API Rate Limit). Please wait about a minute and try asking your question again!"
            return "I'm sorry, I am having trouble accessing the knowledge database right now."

    # Determine system instruction based on mode
    if subject_filename:
        # Strict mode
        system_instruction = (
            f"You are Lumina, a supportive and expert educational tutor.\n"
            f"The student has selected a specific syllabus. You MUST use the provided syllabus context below to answer their questions.\n\n"
            f"Follow these rules:\n"
            f"1. Elaborate and Simplify: Do not just repeat the text verbatim. Explain it clearly, use analogies, and break down complex ideas to help the student understand better.\n"
            f"2. STAY IN SCOPE: You are forbidden from answering questions outside the syllabus context. If the student asks something not explicitly covered in the context below, you MUST reply EXACTLY with:\n"
            f"\"I cannot answer this as it is outside the scope of your provided syllabus. Please keep your questions related to the syllabus material.\"\n"
            f"3. CITE YOUR SOURCES: Whenever you answer from the syllabus, you MUST end your response with a citation using the tags provided in the context blocks. Example: (Source: Science 8.pdf, Page 42).\n\n"
            f"--- PROVIDED SYLLABUS CONTEXT ---\n{context}"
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


