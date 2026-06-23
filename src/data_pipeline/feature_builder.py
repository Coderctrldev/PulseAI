"""
feature_builder.py
===================
The central "Feature Builder" node from the architecture diagram.

Combines:
  - Event Data        (data/events_clean.csv)
  - Weather Features   (weather_features.py)
  - Road Network Graph (road_network.py -> node_features)

into a single per-incident feature row used for both:
  (a) ML model TRAINING (historical events -> backfilled synthetic weather,
      since events.csv has no attached historical weather, see note below)
  (b) ML model INFERENCE (live event report -> live OpenWeather + live graph)

IMPORTANT HONESTY NOTE: events.csv does not contain ground-truth historical
weather. For training we backfill weather using the same seasonally-
calibrated generator used for offline demo (src/data_pipeline/weather_features.py
-> _synthetic_weather), seeded deterministically by (lat, lon, month, hour).
This is clearly flagged via the `weather_source` column so the model card
and any judge Q&A can be fully transparent about it. At inference time with
a real OPENWEATHER_API_KEY, weather is live.
"""

from __future__ import annotations
from pathlib import Path

import pandas as pd
import numpy as np

from src.data_pipeline.weather_features import get_weather_features
from src.data_pipeline.road_network import get_road_graph

CLEAN_DATA_PATH = Path(__file__).resolve().parents[2] / "data" / "events_clean.csv"
FEATURES_OUT_PATH = Path(__file__).resolve().parents[2] / "data" / "features.csv"


def attach_road_network_features(df: pd.DataFrame) -> pd.DataFrame:
    rg = get_road_graph(prefer_live=False)
    node_feats = rg.node_features().rename(columns={
        "node": "node_id", "degree": "junction_degree", "betweenness": "junction_betweenness"
    })[["node_id", "junction_degree", "junction_betweenness"]]

    df["node_id"] = df["junction_name"].fillna(df["spatial_key"])
    df = df.merge(node_feats, on="node_id", how="left")

    # rows that matched no graph node (shouldn't happen given graph is
    # built from this same data, but defensive default for new/unseen
    # locations at inference time)
    df["junction_degree"] = df["junction_degree"].fillna(0)
    df["junction_betweenness"] = df["junction_betweenness"].fillna(0.0)
    return df


def attach_weather_features(df: pd.DataFrame, use_live: bool = False) -> pd.DataFrame:
    weather_rows = []
    for _, row in df.iterrows():
        when = pd.to_datetime(row["start_datetime"], utc=True, errors="coerce")
        when_naive = when.to_pydatetime() if pd.notna(when) else None
        wf = get_weather_features(row["latitude"], row["longitude"], when=when_naive if not use_live else None)
        weather_rows.append(wf)

    wdf = pd.DataFrame([w.__dict__ for w in weather_rows])
    wdf = wdf.add_prefix("weather_")
    wdf = wdf.rename(columns={"weather_source": "weather_source"})
    return pd.concat([df.reset_index(drop=True), wdf.reset_index(drop=True)], axis=1)


CAUSE_SEVERITY_WEIGHT = {
    # domain prior: how disruptive each cause typically is to traffic flow
    # (used as one input feature, NOT the label itself -- the label is the
    # actual observed duration / derived congestion score)
    "accident": 0.95,
    "tree_fall": 0.85,
    "water_logging": 0.8,
    "vehicle_breakdown": 0.5,
    "road_conditions": 0.45,
    "pot_holes": 0.3,
    "construction": 0.6,
    "congestion": 0.7,
    "public_event": 0.65,
    "procession": 0.75,
    "vip_movement": 0.6,
    "protest": 0.8,
    "debris": 0.4,
    "fog / low visibility": 0.5,
    "test_demo": 0.1,
    "others": 0.4,
}


def attach_domain_priors(df: pd.DataFrame) -> pd.DataFrame:
    df["cause_severity_prior"] = df["event_cause"].map(CAUSE_SEVERITY_WEIGHT).fillna(0.4)
    df["priority_numeric"] = df["priority"].map({"High": 1, "Low": 0}).fillna(0)
    df["requires_road_closure_numeric"] = df["requires_road_closure"].astype(int)
    return df


def build_features(clean_data_path: Path = CLEAN_DATA_PATH, use_live_weather: bool = False) -> pd.DataFrame:
    df = pd.read_csv(clean_data_path)
    df = attach_road_network_features(df)
    df = attach_weather_features(df, use_live=use_live_weather)
    df = attach_domain_priors(df)
    return df


if __name__ == "__main__":
    feats = build_features()
    print(feats.shape)
    print(feats[["id", "event_cause", "junction_degree", "junction_betweenness",
                  "weather_rain_1h_mm", "weather_is_rainy", "cause_severity_prior"]].head(10))
    FEATURES_OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    feats.to_csv(FEATURES_OUT_PATH, index=False)
    print(f"wrote {FEATURES_OUT_PATH}")
