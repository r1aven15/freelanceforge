FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    FFORGE_HOST=0.0.0.0 \
    FFORGE_PORT=12000 \
    FFORGE_DB=/app/data/forge.db

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN mkdir -p /app/data/deliverables

EXPOSE 12000

CMD ["python", "run.py", "serve"]
