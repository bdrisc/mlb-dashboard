FROM python:3.12-slim
WORKDIR /code
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 8000
CMD ["sh", "-c", "python -m app.cli init-db && python -m app.cli seed && uvicorn app.api:app --host 0.0.0.0 --port 8000"]
