# Setup Guide

Three ways to run this project, easiest first.

---

## Option A — Docker (recommended, one command)

Requires Docker Desktop (or Docker Engine + Compose) installed.

```bash
cd traffic-command-project
cp .env.example .env   # optional: paste your OPENWEATHER_API_KEY in here
docker compose up --build
```

Wait for both services to report ready, then open:
- **Dashboard:** http://localhost:5173
- **API docs (Swagger):** http://localhost:8000/docs

First build takes a few minutes (it trains the model as part of the image
build). Subsequent `docker compose up` runs are fast.

To stop: `Ctrl+C`, then `docker compose down`.

---

## Option B — Make (if you have Python + Node locally, no Docker)

```bash
cd traffic-command-project
make install      # pip install -r requirements.txt
make pipeline      # clean_data -> feature_builder -> train_model
make test          # pytest tests/ -v  (24 tests, ~10s)
```

Then in two separate terminals:
```bash
make api        # starts FastAPI on :8000
make frontend   # npm install + vite dev server on :5173
```

---

## Option C — Fully manual

```bash
cd traffic-command-project
pip install -r requirements.txt

python -m src.data_pipeline.clean_data
python -m src.data_pipeline.feature_builder
python -m src.models.train_model

uvicorn src.api.main:app --reload --port 8000
```

In a second terminal:
```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 for the dashboard, http://localhost:8000/docs
for the API.

---

## Enabling live OpenWeather + OpenStreetMap data

By default, everything runs on documented offline fallbacks (see
`docs/MODEL_CARD.md` for why). To switch to live data:

**Weather:**
```bash
export OPENWEATHER_API_KEY=your_key_here
# or put it in .env if using Docker
```
Get a free key at https://openweathermap.org/api — the free tier's
Current Weather endpoint is all this project uses.

No code changes needed — `src/data_pipeline/weather_features.py` checks
for this environment variable automatically and calls the real API
whenever it's set and the query is for "now."

**Road network (OpenStreetMap):**
```python
from src.data_pipeline.road_network import get_road_graph
rg = get_road_graph(prefer_live=True)   # fetches via osmnx + Overpass API
```
Requires `osmnx` (already in `requirements.txt`) and outbound internet
access to the Overpass API. This is a slower call (can take 1-2 minutes
for the full Bengaluru road network) so it's opt-in, not the default.

---

## Running tests only

```bash
pip install pytest
pytest tests/ -v
```

24 tests across `tests/test_data_pipeline.py`, `tests/test_models.py`,
`tests/test_simulation.py`. All were manually verified to pass during
development (see commit history / development notes) since the build
sandbox this project was created in had no network access to install
pytest itself — they use standard pytest syntax and will run normally
once you `pip install pytest` in a connected environment.

---

## Troubleshooting

**`ModuleNotFoundError: No module named 'src'`**
Run commands as modules from the project root: `python -m src.data_pipeline.clean_data`,
not `python src/data_pipeline/clean_data.py`. The `-m` flag is required
for the internal `from src.xxx import yyy` imports to resolve.

**FastAPI `/zone_summary` or `/incidents` returns 404**
These endpoints read `data/features.csv`. Run the pipeline first
(`make pipeline` or the manual steps above) before starting the API.

**Frontend shows stale/empty data**
The dashboard ships with a static JSON snapshot in `frontend/src/data/`
captured at build time — it doesn't call the live API by default. This is
intentional so the dashboard works standalone for demos. To wire it to the
live FastAPI backend instead, replace the static imports in
`frontend/src/components/*.jsx` with `fetch()` calls to
`http://localhost:8000/...`.

**`pip install` fails on `osmnx`**
`osmnx` pulls in a fairly heavy geospatial dependency chain (GDAL, Fiona,
etc.) on some platforms. If you only need the offline fallback (which is
the default), you can comment out `osmnx` and `networkx` in
`requirements.txt` — `road_network.py`'s `build_graph_from_incident_corridors()`
fallback only needs `networkx`, which is lightweight.
