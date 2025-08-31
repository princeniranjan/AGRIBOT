# rag_setup.py
import os
from langchain_community.document_loaders import PyPDFLoader, TextLoader
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_community.vectorstores import Chroma
from langchain_community.embeddings import OllamaEmbeddings

DATA_PATH = "data"
DB_PATH = "vectorstore"

def load_documents():
    docs = []
    for file in os.listdir(DATA_PATH):
        file_path = os.path.join(DATA_PATH, file)
        if file.endswith(".pdf"):
            loader = PyPDFLoader(file_path)
        elif file.endswith(".txt"):
            loader = TextLoader(file_path)
        else:
            continue
        docs.extend(loader.load())
    return docs

def create_vector_store():
    print("Loading documents...")
    docs = load_documents()
    print(f"Loaded {len(docs)} documents.")

    text_splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=100)
    split_docs = text_splitter.split_documents(docs)

    print("Creating embeddings...")
    embeddings = OllamaEmbeddings(model="nomic-embed-text")

    print("Storing in Chroma...")
    db = Chroma.from_documents(split_docs, embeddings, persist_directory=DB_PATH)
    db.persist()
    print("Vector store created at:", DB_PATH)

if __name__ == "__main__":
    create_vector_store()
