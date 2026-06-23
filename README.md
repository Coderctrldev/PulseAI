# Bengaluru Traffic Impact & Signal Optimization System

A full-stack traffic management pipeline built on **real Bengaluru Traffic
Police incident data** (8,170 events, Nov 2023 – Apr 2024): predicts the
likely impact of road incidents, recommends manpower/barricade/diversion
resource allocation, and optimizes traffic signal timing using simulation —
end to end, from raw CSV to an interactive dashboard.

```
OpenWeather API ──────┐                      ┌── OpenStreetMap API
                       ▼                      ▼
Event Data ───►  Feature Builder  ◄──────────────
                       │
                       ▼
              ML Impact Model (duration regression)
                       │
                       ▼
        Impact Prediction Layer (congestion risk score, 0-100)
                       │
      ┌────────────────┼────────────────┐
      ▼                ▼                ▼
  Manpower         Barricades       Diversions
      │                │                │
      └────────────────┼────────────────┘
                       ▼
        Signal Timing Recommendation Engine (Webster's method)
                       │
                       ▼
              Simulation Engine (baseline vs optimized delay)
                       │
                       ▼
          Feedback + Evaluation Loop → Model Retraining
```

## Why this is honest, not hype

`events.csv` is an **incident log**, not a traffic-flow dataset — it has no
vehicle counts, speeds, or congestion measurements. Every layer of this
project is built to be explicit about what's measured vs. derived:

| Layer | What it is | Ground truth? |
|---|---|---|
| Duration regression (`train_model.py`) | Gradient-boosted regressor on `log1p(resolution minutes)` | **Yes** — real `closed_datetime` for 3,138/8,170 incidents |
| Congestion Risk Score (`congestion_score.py`) | Documented weighted composite of predicted duration + road criticality + weather + closure/peak flags | **No** — explicitly labeled derived index, not measured congestion |
| Signal timing (`signal_timing.py`) | Webster's method (1958), textbook traffic engineering | Formula is real; per-approach demand is a documented proxy from congestion risk, not loop-detector counts |
| Simulation (`simulation_engine.py`) | Webster's delay formula comparing baseline vs. optimized plans | Same proxy-demand caveat, clearly logged |

Full rationale and disclosed data quirks: **[`docs/MODEL_CARD.md`](docs/MODEL_CARD.md)**.

## Project layout

```
traffic-project/
├── README.md
├── LICENSE
├── Makefile
├── Dockerfile                      # backend image
├── docker-compose.yml
├── .env.example
├── .gitignore
├── .github/workflows/ci.yml        # pytest + frontend build on every push
├── data/
│   ├── events_raw.csv              # your uploaded dataset, untouched
│   ├── events_clean.csv            # cleaned (generated)
│   ├── features.csv                # full feature matrix (generated)
│   ├── model/                      # trained model + metrics.json (generated)
│   └── feedback/                   # outcome logs for retraining loop (generated)
├── src/
│   ├── data_pipeline/
│   │   ├── clean_data.py           # raw -> clean, documented decisions
│   │   ├── weather_features.py     # real OpenWeather client + offline fallback
│   │   ├── road_network.py         # real OSM/osmnx client + offline fallback
│   │   └── feature_builder.py      # combines all three into the training matrix
│   ├── models/
│   │   ├── train_model.py          # HistGradientBoostingRegressor, 5-fold CV
│   │   ├── congestion_score.py     # derived composite risk score (documented weights)
│   │   ├── resource_allocation.py  # rules-based manpower/barricades/diversions
│   │   └── feedback_loop.py        # outcome logging + retrain trigger
│   ├── simulation/
│   │   ├── signal_timing.py        # Webster's cycle length + green split
│   │   └── simulation_engine.py    # baseline vs optimized delay comparison
│   └── api/
│       └── main.py                 # FastAPI backend exposing the full pipeline
├── frontend/                       # React + Vite dashboard ("Traffic Command")
│   └── Dockerfile                  # frontend image
├── notebooks/01_eda.ipynb          # the exploratory analysis behind every design choice
├── tests/                          # pytest suite, 24 tests across 3 files
└── docs/
    ├── ARCHITECTURE.md             # design rationale for every pipeline stage
    └── pitch_deck/Traffic_Command_Pitch.pptx
```

## Running it

### Quickest path: Docker

```bash
cp .env.example .env   # optionally add your OPENWEATHER_API_KEY
docker compose up --build
# Backend:  http://localhost:8000/docs
# Frontend: http://localhost:5173
```

### Or with make

```bash
make install
make pipeline   # clean_data -> feature_builder -> train_model
make test
make api        # in one terminal
make frontend   # in another terminal
```

### Manual steps

### 1. Backend pipeline (Python)

```bash
pip install -r requirements.txt

# run the full pipeline once, in order:
python -m src.data_pipeline.clean_data        # raw -> data/events_clean.csv
python -m src.data_pipeline.feature_builder    # -> data/features.csv
python -m src.models.train_model               # -> data/model/duration_model.joblib + metrics.json
python -m src.models.congestion_score           # sanity-check scoring on the full dataset
python -m src.simulation.simulation_engine      # sanity-check signal optimization demo

# start the API
uvicorn src.api.main:app --reload --port 8000
# then open http://localhost:8000/docs for interactive Swagger UI
```

To use **live** weather/OSM instead of the offline fallback:
```bash
export OPENWEATHER_API_KEY=your_key_here
# road_network.py: call get_road_graph(prefer_live=True) for a live OSM fetch
```

### 2. Frontend dashboard

```bash
cd frontend
npm install
npm run dev
# open http://localhost:5173
```

The dashboard ships with a static JSON snapshot of scored incidents
(`frontend/src/data/*.json`) so it works standalone for demos without the
backend running. The **Signal Lab** tab is a fully live, interactive
Webster's-method calculator (no backend needed) — its JS logic is a verified
numerical match to `signal_timing.py`/`simulation_engine.py`.

### 3. Tests

```bash
pip install pytest
pytest tests/ -v
```

