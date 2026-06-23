.PHONY: install pipeline train test api frontend docker clean

install:
	pip install -r requirements.txt

# Run the full data -> features -> model pipeline in order
pipeline:
	python -m src.data_pipeline.clean_data
	python -m src.data_pipeline.feature_builder
	python -m src.models.train_model

train: pipeline

test:
	pytest tests/ -v

api:
	uvicorn src.api.main:app --reload --port 8000

frontend:
	cd frontend && npm install && npm run dev

docker:
	docker compose up --build

clean:
	find . -name "__pycache__" -type d -exec rm -rf {} + 2>/dev/null || true
	rm -f data/events_clean.csv data/features.csv data/model/*.joblib
