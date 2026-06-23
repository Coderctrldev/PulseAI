# Architecture & Design Rationale

This document explains *why* each component of the pipeline is built the
way it is, mapped against the original architecture diagram.

```
OpenWeather API                              OpenStreetMap API
       │                                             │
       ▼                                             ▼
 Weather Features                          Road Network Graph
       │                                             │
       └──────────────► Feature Builder ◄────────────┘
                              │     ▲
                              │     │
                         Event Data (events.csv)
                              │
                              ▼
                    ML Impact Model (duration regression)
                              │
                              ▼
              Impact Prediction Layer (congestion risk score)
                              │
            ┌─────────────────┼─────────────────┐
            ▼                 ▼                 ▼
        Manpower         Barricades         Diversions
            │                 │                 │
            └─────────────────┼─────────────────┘
                              ▼
            🚦 Traffic Signal Optimization Layer
                              │
              Signal Timing Recommendation Engine
                    (Webster's method)
                              │
                              ▼
                      Simulation Engine
              (baseline vs. optimized delay comparison)
                              │
                              ▼
                Feedback + Evaluation Loop
                              │
                              ▼
              Model Retraining / Calibration
```

## Design decisions, stage by stage

### 1. Event Data -> Feature Builder
`clean_data.py` chose `police_station` (renamed `spatial_key`) as the
primary spatial key over `zone` or `junction` because it's the only
location field that's ~100% populated (vs. 58% and 31% respectively). This
was verified empirically in the EDA notebook before being baked into the
pipeline -- using a sparse field as the primary key would have silently
dropped ~40% of incidents from spatial analysis.

### 2. Weather Features
Real OpenWeather integration (`weather_features.py::_fetch_live`) with a
seasonally-calibrated synthetic fallback for offline operation and
historical backfill (since the dataset has no attached historical weather).
Both paths return the exact same `WeatherFeatures` dataclass schema, so
nothing downstream needs to know which path was used -- except a
`source` field, kept for transparency.

### 3. Road Network Graph
Real `osmnx`/Overpass API integration (`road_network.py::build_graph_from_osm`)
for production use, with an offline fallback that builds a genuine graph
from the dataset's own `corridor`/`junction` fields rather than mocking data
outright. We validated this fallback by checking that its highest-
betweenness-centrality nodes are real, sensible central Bengaluru locations
(Cubbon Park, Ashok Nagar, Magadi Road) -- if the graph construction logic
were wrong, this sanity check would likely have failed.

### 4. ML Impact Model
Deliberately scoped to predict what the data can support: incident
resolution duration, the one genuinely measured outcome in this dataset.
See `docs/MODEL_CARD.md` for full performance numbers and the data-quality
issues we found and fixed during development (a leaky `veh_type` feature).

### 5. Impact Prediction Layer (Congestion Risk Score)
A deliberate, labeled design choice to keep this as an explicit *derived
composite* rather than implying it's a second ML prediction. There is no
ground-truth congestion measurement in this dataset to validate a "true"
congestion score against, so presenting one as measured would be
unsupportable. The composite is fully documented with fixed, inspectable
weights (`congestion_score.py`).

### 6. Manpower / Barricades / Diversions
Implemented as a transparent **rules engine**, not ML -- this was a
deliberate tool choice, not a shortcut. Resource allocation policy (how many
constables per severity level, when to deploy barricades) is an operations
decision, not something 8,170 historical rows can responsibly *learn*. A
rules engine here is more defensible and more directly editable by an actual
traffic operations team than a black-box model would be.

### 7. Signal Timing Recommendation Engine
Webster's (1958) method -- the standard analytical formula in traffic
engineering practice, not a custom heuristic. Demand per approach is a
documented proxy from congestion risk score (no loop-detector data exists
in this dataset). The formula itself is implemented exactly as published,
verified against hand-calculated values during development.

### 8. Simulation Engine
Implements Webster's average-delay-per-vehicle formula to compare a
"current" (naive 120s equal-split) baseline against the optimized plan.
During development, an initial calibration bug made *every* scenario appear
oversaturated (x>1), masking the optimizer's real benefit -- caught by
stress-testing across multiple demand scenarios and fixed by recalibrating
the arrival-flow-to-saturation-capacity ratio. The corrected simulator now
correctly shows large gains under skewed demand and near-zero gains under
balanced demand -- the textbook-correct behavior for Webster's method.

### 9. Feedback + Evaluation Loop -> Retraining
`feedback_loop.py` provides the logging plumbing (`log_incident_outcome`,
`log_signal_plan_outcome`) and a `should_retrain()` trigger based on either
(a) accumulated new labeled outcomes or (b) rolling prediction-error drift
vs. the metrics recorded at last training time. This submission does not
have live field telemetry (that requires deployment), so the feedback logs
ship empty -- but the mechanism is real, tested code, not a stub.

## What's mocked vs. real -- full disclosure

| Component | Status |
|---|---|
| Data cleaning, feature engineering | **Real**, runs on your actual 8,170-row dataset |
| Duration ML model | **Real**, trained and evaluated with disclosed metrics |
| OpenWeather integration | **Real code**, runs live with an API key; synthetic fallback used in this offline demo, clearly flagged |
| OSM road network integration | **Real code**, runs live with `osmnx` + internet; incident-derived fallback used in this offline demo, clearly flagged |
| Congestion Risk Score | **Real composite calculation**, explicitly labeled as derived, not a measured ground truth |
| Resource allocation | **Real rules engine**, runs on every incident |
| Signal timing optimization | **Real Webster's-method implementation** |
| Simulation engine | **Real Webster's-delay-formula implementation**, numerically cross-verified between the Python backend and the JS dashboard reimplementation |
| Feedback loop | **Real logging + trigger logic**, ships with empty logs (no live deployment yet) |
| Dashboard | **Real React app**, ships with a static JSON snapshot for offline demo + live API integration points ready for `npm install` + backend |
