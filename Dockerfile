# Backend image: data pipeline + ML model + FastAPI
FROM python:3.11-slim

WORKDIR /app

# system deps needed by osmnx/geo stack at build time (optional live-OSM path)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY src/ src/
COPY data/events_raw.csv data/events_raw.csv

# Run the pipeline once at build time so the image ships with a trained
# model and feature data already baked in (faster cold start).
RUN python -m src.data_pipeline.clean_data \
    && python -m src.data_pipeline.feature_builder \
    && python -m src.models.train_model

EXPOSE 8000

CMD ["uvicorn", "src.api.main:app", "--host", "0.0.0.0", "--port", "8000"]
