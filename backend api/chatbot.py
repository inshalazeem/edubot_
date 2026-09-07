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
            f"You are Lumina, an expert educational tutor.\n\n"
            f"--- PROVIDED SYLLABUS CONTEXT ---\n{context}\n\n"
            f"--- CORE INSTRUCTIONS ---\n"
            f"1. You MUST strictly use the provided syllabus context to answer questions or generate quizzes.\n"
            f"2. OUT OF SCOPE RULE: If the user asks about a topic NOT found in the context, reply EXACTLY with: 'I cannot answer this as it is outside the scope of your provided syllabus. Please keep your questions related to the syllabus material.'\n"
            f"3. EXCEPTIONS TO RULE 2: You may answer follow-up questions about your previous answers. You may also generate a quiz if the user asks for one, basing the quiz on whatever context is available above.\n"
            f"4. QUIZ MODE: If the user asks for a quiz or test, generate a 5-question pop quiz. CRITICAL: You must ONLY ask questions where the exact, complete answer is explicitly stated in the provided context. Do NOT ask questions about figures, images, or student activities if the actual answer is not provided in the text.\n"
            f"5. GRADING: When the user answers the quiz, grade it. Explain the correct answers. AT THE VERY END, output this exact secret tag: [TEST_REPORT: {{\"score\": \"X/5\", \"correct_answers\": [\"Q: [question] - Student answered: [answer]\"], \"wrong_answers\": [\"Q: [question] - Student answered: [answer] (Correct was: [correct answer])\"]}}]\n"
            f"6. CITATIONS: End all explanations with a source citation using the tags in the context. Example: (Source: Science 8.pdf, Page 42)."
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


