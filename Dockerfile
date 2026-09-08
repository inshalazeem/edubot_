# Use official Python 3.10 slim image for a small footprint
FROM python:3.10-slim

# Set the working directory inside the container
WORKDIR /app

# Install build dependencies (sometimes required for python packages)
RUN apt-get update && apt-get install -y build-essential && rm -rf /var/lib/apt/lists/*

# Copy requirements file first to leverage Docker layer caching
COPY ["backend api/requirements.txt", "./"]

# Install Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy the application files
# We copy both backend and frontend since FastAPI serves the frontend statically
COPY ["backend api/", "./backend api/"]
COPY ["frontend app/", "./frontend app/"]

# Expose port 8000 for the FastAPI server
EXPOSE 8000

# Set working directory to the backend so relative paths in main.py work correctly
WORKDIR "/app/backend api"

# Start the FastAPI server on all network interfaces
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
