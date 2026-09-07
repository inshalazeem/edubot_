import os
from dotenv import load_dotenv
from langchain_community.document_loaders import PyPDFDirectoryLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_chroma import Chroma
from langchain_huggingface import HuggingFaceEmbeddings

load_dotenv()

print("Loading PDFs from data folder... This might take a minute.")
# Load ALL PDFs in the data directory
loader = PyPDFDirectoryLoader("data")
docs = loader.load()
print(f"Loaded {len(docs)} pages.")

# 2. Split the text into manageable chunks
print("Splitting text into paragraphs...")
text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=1000,
    chunk_overlap=200,
    length_function=len,
)
chunks = text_splitter.split_documents(docs)
print(f"Created {len(chunks)} text chunks.")

from langchain_google_genai import GoogleGenerativeAIEmbeddings
import time
import shutil

# 3. Create embeddings and store in ChromaDB using Google (Uses NO RAM, unlike HuggingFace)
print("Converting text to vectors using Google AI... this takes exactly 0 RAM!")
embeddings = GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-2")

# We must process in small batches to avoid hitting Google's 100 Requests Per Minute limit!
db = Chroma(persist_directory="./chroma_db_google", embedding_function=embeddings)

batch_size = 10
total_batches = (len(chunks) // batch_size) + 1

for i in range(0, len(chunks), batch_size):
    batch = chunks[i:i+batch_size]
    print(f"Processing batch {i//batch_size + 1} of {total_batches}...")
    
    success = False
    while not success:
        try:
            db.add_documents(batch)
            success = True
        except Exception as e:
            if "429" in str(e) or "RESOURCE_EXHAUSTED" in str(e):
                print("Hit rate limit. Sleeping for 30 seconds before retrying...")
                time.sleep(30)
            else:
                raise e
    
    # Sleep to respect the 100 Requests Per Minute free tier quota
    time.sleep(4)

print("Success! Your books have been stored in the chroma_db folder.")
