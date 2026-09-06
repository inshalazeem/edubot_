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

from langchain_huggingface import HuggingFaceEmbeddings

# 3. Create embeddings and store in ChromaDB
print("Converting text to vectors and saving to database... (This requires internet only the first time to download the model)")
embeddings = HuggingFaceEmbeddings(model_name="all-MiniLM-L6-v2")

# This saves a 'chroma_db' folder in the current directory
db = Chroma.from_documents(
    documents=chunks,
    embedding=embeddings,
    persist_directory="./chroma_db"
)

print("Success! Your books have been stored in the chroma_db folder.")
