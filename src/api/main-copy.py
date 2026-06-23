"""
main.py
=======
FastAPI backend tying together the full pipeline from the architecture
diagram:

  Event Data + Weather + Road Network -> Feature Builder -> ML Impact Model
  -> Impact Prediction Layer -> Manpower/Barricades/Diversions
  -> Signal Timing Recommendation Engine -> Simulation Engine
  -> Feedback + Evaluation Loop

Run locally:
    pip install -r requirements.txt
    uvicorn src.api.main:app --reload --port 8000

Then visit http://localhost:8000/docs for interactive Swagger UI.
"""

from __future__ import annotations
from pathlib import Path
from datetime import datetime, timezone
from typing import Optional, Dict, List

import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from src.data_pipeline.weather_features import get_weather_features
from src.data_pipeline.road_network import get_road_graph
from src.models.congestion_score import CongestionScorer, aggregate_by_spatial_key
from src.models.resource_allocation import recommend_resources
from src.simulation.simulation_engine import compare_plans
from src.models.feedback_loop import log_incident_outcome, should_retrain

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
FEATURES_PATH = DATA_DIR / "features.csv"

app = FastAPI(
    title="Bengaluru Traffic Impact & Signal Optimization API",
    description=(
        "Predicts incident impact (congestion risk score), recommends "
        "resource allocation, and optimizes signal timing for Bengaluru "
        "traffic junctions. Built on real Bengaluru Traffic Police incident "
        "data (Nov 2023-Apr 2024)."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# loaded once at startup
_scorer: Optional[CongestionScorer] = None
_road_graph = None
_node_features_df: Optional[pd.DataFrame] = None


@app.on_event("startup")
def load_models():
    global _scorer, _road_graph, _node_features_df
    _scorer = CongestionScorer()
    _road_graph = get_road_graph(prefer_live=False)
    _node_features_df = _road_graph.node_features()
    print(f"[api] loaded model + road graph ({_road_graph.source}, "
          f"{_road_graph.graph.number_of_nodes()} nodes)")


# ---------------------------------------------------------------- schemas --

class IncidentInput(BaseModel):
    event_cause: str = Field(..., examples=["vehicle_breakdown"])
    event_type: str = Field("unplanned", examples=["unplanned", "planned"])
    corridor: str = Field("Non-corridor")
    priority: str = Field("Low", examples=["Low", "High"])
    requires_road_closure: bool = False
    latitude: float = Field(..., examples=[12.9352])
    longitude: float = Field(..., examples=[77.6146])
    junction_name: Optional[str] = None
    spatial_key: Optional[str] = Field(None, description="police_station name; used for zone rollups")
    start_datetime: Optional[str] = Field(None, description="ISO8601; defaults to now")
    use_live_weather: bool = False


class IncidentScoreResponse(BaseModel):
    congestion_risk_score: float
    risk_band: str
    predicted_duration_minutes: float
    component_breakdown: Dict[str, float]
    manpower_count: int
    barricades_count: int
    diversion_recommended: bool
    diversion_radius_m: int
    specialist_team: Optional[str]
    response_priority: str
    rationale: List[str]
    weather_source: str
    road_graph_source: str


class SignalRequest(BaseModel):
    junction_name: str
    approach_congestion_scores: Dict[str, float] = Field(
        ..., examples=[{"North": 68.0, "South": 52.0, "East": 74.0, "West": 45.0}]
    )


class OutcomeFeedback(BaseModel):
    incident_id: str
    predicted_duration_minutes: float
    actual_duration_minutes: float


CAUSE_SEVERITY_WEIGHT = {
    "accident": 0.95, "tree_fall": 0.85, "water_logging": 0.8,
    "vehicle_breakdown": 0.5, "road_conditions": 0.45, "pot_holes": 0.3,
    "construction": 0.6, "congestion": 0.7, "public_event": 0.65,
    "procession": 0.75, "vip_movement": 0.6, "protest": 0.8, "debris": 0.4,
    "fog / low visibility": 0.5, "test_demo": 0.1, "others": 0.4,
}


def _build_feature_row(incident: IncidentInput) -> pd.DataFrame:
    when = pd.to_datetime(incident.start_datetime, utc=True, errors="coerce") if incident.start_datetime else pd.Timestamp.now(tz="UTC")
    if pd.isna(when):
        when = pd.Timestamp.now(tz="UTC")

    wf = get_weather_features(incident.latitude, incident.longitude,
                               when=None if incident.use_live_weather else when.to_pydatetime())

    node_id = incident.junction_name or incident.spatial_key or "Unknown"
    node_row = _node_features_df[_node_features_df["node"] == node_id]
    junction_degree = float(node_row["degree"].iloc[0]) if len(node_row) else 0.0
    junction_betweenness = float(node_row["betweenness"].iloc[0]) if len(node_row) else 0.0

    hour = when.hour
    dow = when.dayofweek
    is_weekend = int(dow in (5, 6))
    is_peak_hour = int((4 <= hour <= 8) or (18 <= hour <= 22))

    row = {
        "id": "live_query",
        "event_cause": incident.event_cause,
        "event_type": incident.event_type,
        "corridor": incident.corridor,
        "junction_degree": junction_degree,
        "junction_betweenness": junction_betweenness,
        "weather_temp_c": wf.temp_c,
        "weather_humidity_pct": wf.humidity_pct,
        "weather_rain_1h_mm": wf.rain_1h_mm,
        "weather_wind_speed_ms": wf.wind_speed_ms,
        "weather_visibility_m": wf.visibility_m,
        "weather_is_rainy": wf.is_rainy,
        "weather_is_low_visibility": wf.is_low_visibility,
        "weather_is_extreme_weather": wf.is_extreme_weather,
        "cause_severity_prior": CAUSE_SEVERITY_WEIGHT.get(incident.event_cause, 0.4),
        "priority_numeric": 1 if incident.priority == "High" else 0,
        "requires_road_closure_numeric": int(incident.requires_road_closure),
        "hour": hour, "dow": dow, "is_weekend": is_weekend, "is_peak_hour": is_peak_hour,
        "latitude": incident.latitude, "longitude": incident.longitude,
        "spatial_key": incident.spatial_key or node_id,
    }
    return pd.DataFrame([row]), wf.source


# --------------------------------------------------------------- endpoints --

@app.get("/")
def root():
    return {
        "service": "Bengaluru Traffic Impact & Signal Optimization API",
        "docs": "/docs",
        "endpoints": ["/score_incident", "/zone_summary", "/signal_plan", "/feedback/outcome", "/feedback/retrain_status"],
    }


@app.post("/score_incident", response_model=IncidentScoreResponse)
def score_incident(incident: IncidentInput):
    if _scorer is None:
        raise HTTPException(status_code=503, detail="Model not loaded")

    feature_row, weather_source = _build_feature_row(incident)
    scored = _scorer.score(feature_row).iloc[0]

    plan = recommend_resources(
        congestion_risk_score=scored["congestion_risk_score"],
        risk_band=scored["risk_band"],
        requires_road_closure=incident.requires_road_closure,
        event_cause=incident.event_cause,
        junction_betweenness=scored["junction_betweenness"],
        predicted_duration_minutes=scored["predicted_duration_minutes"],
    )

    return IncidentScoreResponse(
        congestion_risk_score=scored["congestion_risk_score"],
        risk_band=scored["risk_band"],
        predicted_duration_minutes=scored["predicted_duration_minutes"],
        component_breakdown={
            "duration": scored["duration_component"],
            "criticality": scored["criticality_component"],
            "weather": scored["weather_component"],
            "closure": scored["closure_component"],
            "peak_hour": scored["peak_component"],
        },
        manpower_count=plan.manpower_count,
        barricades_count=plan.barricades_count,
        diversion_recommended=plan.diversion_recommended,
        diversion_radius_m=plan.diversion_radius_m,
        specialist_team=plan.specialist_team,
        response_priority=plan.response_priority,
        rationale=plan.rationale,
        weather_source=weather_source,
        road_graph_source=_road_graph.source,
    )


@app.get("/zone_summary")
def zone_summary(top_n: int = 15):
    """Zone/junction-level congestion risk rollup across the full historical
    dataset, scored with the current model. Powers the dashboard's risk map."""
    if not FEATURES_PATH.exists():
        raise HTTPException(status_code=404, detail="features.csv not found; run the data pipeline first")
    feats = pd.read_csv(FEATURES_PATH)
    scored = _scorer.score(feats)
    agg = aggregate_by_spatial_key(scored)
    return agg.head(top_n).to_dict("records")


@app.get("/incidents")
def list_incidents(limit: int = 50, risk_band: Optional[str] = None):
    """Raw + scored incident feed, for the dashboard's incident table/map."""
    if not FEATURES_PATH.exists():
        raise HTTPException(status_code=404, detail="features.csv not found; run the data pipeline first")
    feats = pd.read_csv(FEATURES_PATH)
    scored = _scorer.score(feats)
    if risk_band:
        scored = scored[scored["risk_band"] == risk_band]
    cols = ["id", "event_cause", "event_type", "spatial_key", "zone_district", "junction_name",
            "latitude", "longitude", "start_datetime", "status",
            "congestion_risk_score", "risk_band", "predicted_duration_minutes"]
    
    result = scored[cols].head(limit).fillna("")

    return result.to_dict("records")


@app.post("/signal_plan")
def signal_plan(req: SignalRequest):
    result = compare_plans(req.junction_name, req.approach_congestion_scores)
    return {
        "junction": result["junction"],
        "baseline": {
            "cycle_length_s": result["baseline_simulation"].cycle_length_s,
            "avg_delay_per_vehicle_s": result["baseline_simulation"].avg_delay_per_vehicle_s,
            "approaches": [ar.__dict__ for ar in result["baseline_simulation"].approach_results],
        },
        "optimized": {
            "cycle_length_s": result["optimized_simulation"].cycle_length_s,
            "avg_delay_per_vehicle_s": result["optimized_simulation"].avg_delay_per_vehicle_s,
            "approaches": [ar.__dict__ for ar in result["optimized_simulation"].approach_results],
            "phases": [{"phase_name": p.phase_name, "green_time_s": p.green_time_s, "relative_demand": p.relative_demand}
                       for p in result["optimized_plan"].phases],
        },
        "avg_delay_reduction_pct": result["avg_delay_reduction_pct"],
        "verdict": result["verdict"],
    }


@app.post("/feedback/outcome")
def feedback_outcome(fb: OutcomeFeedback):
    row = log_incident_outcome(fb.incident_id, fb.predicted_duration_minutes, fb.actual_duration_minutes)
    return {"logged": row, "retrain_status": should_retrain()}


@app.get("/feedback/retrain_status")
def retrain_status():
    return should_retrain()


@app.get("/model/metrics")
def model_metrics():
    import json
    metrics_path = DATA_DIR / "model" / "metrics.json"
    if not metrics_path.exists():
        raise HTTPException(status_code=404, detail="metrics.json not found; train the model first")
    with open(metrics_path) as f:
        return json.load(f)
