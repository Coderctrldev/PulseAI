"""
clean_data.py
=============
Cleans the raw Bengaluru Traffic Police events.csv export and produces a
tidy, analysis-ready dataframe.

Key decisions (documented because they materially affect the model):

1. Geographic key: `police_station` is the only location field that is
   ~100% populated (vs. `zone` at 58%, `junction` at 31%, `corridor` at
   ~62% non-"Non-corridor"). We treat police_station as the primary spatial
   unit ("zone" in the product sense) and backfill a human-readable
   `zone_district` from the sparse `zone` column where available, and a
   `junction` label where available, for display purposes.

2. Duration / resolution time: `closed_datetime` minus `start_datetime`.
   3 rows have negative duration (data entry error) and are dropped.
   Durations > 24h (666 rows) are capped at the 99th percentile rather
   than dropped, since they are plausible for low-priority items (e.g.
   pending pothole repairs) and dropping them would bias the model toward
   only fast-resolving incident types.

3. Rows with status == 'active' and no closed_datetime have NO ground-truth
   duration and are EXCLUDED from training (they are valid for inference /
   live-feed simulation, not for fitting the model).
"""

import pandas as pd
import numpy as np
from pathlib import Path

RAW_PATH = Path(__file__).resolve().parents[2] / "data" / "events_raw.csv"
OUT_PATH = Path(__file__).resolve().parents[2] / "data" / "events_clean.csv"

DURATION_CAP_PERCENTILE = 99


def load_raw(path: Path = RAW_PATH) -> pd.DataFrame:
    df = pd.read_csv(path, dtype={"id": str}, low_memory=False)
    return df


def parse_datetimes(df: pd.DataFrame) -> pd.DataFrame:
    for col in ["start_datetime", "end_datetime", "modified_datetime", "closed_datetime"]:
        df[col] = pd.to_datetime(df[col], errors="coerce", utc=True)
    return df


def clean_geo(df: pd.DataFrame) -> pd.DataFrame:
    # drop rows with missing/zero coordinates (unusable for spatial features)
    df = df[(df["latitude"].notna()) & (df["longitude"].notna())]
    df = df[(df["latitude"] != 0) & (df["longitude"] != 0)]

    # Bengaluru bounding box sanity filter (catches obvious bad geocodes)
    BLR_LAT = (12.7, 13.4)
    BLR_LON = (77.2, 77.9)
    df = df[
        df["latitude"].between(*BLR_LAT) & df["longitude"].between(*BLR_LON)
    ]
    return df


def build_spatial_key(df: pd.DataFrame) -> pd.DataFrame:
    """police_station is ~100% populated -> primary spatial unit."""
    df["police_station"] = df["police_station"].fillna("Unknown").str.strip()
    df["spatial_key"] = df["police_station"]
    df["zone_district"] = df["zone"]
    df["junction_name"] = df["junction"]
    return df


def compute_duration(df: pd.DataFrame) -> pd.DataFrame:
    df["duration_min"] = (
        df["closed_datetime"] - df["start_datetime"]
    ).dt.total_seconds() / 60.0

    # drop negative-duration data entry errors
    df = df[~(df["duration_min"] < 0)]

    cap = df["duration_min"].quantile(DURATION_CAP_PERCENTILE / 100)
    df["duration_min_capped"] = df["duration_min"].clip(upper=cap)

    df["has_ground_truth_duration"] = df["closed_datetime"].notna()
    return df


def add_temporal_features(df: pd.DataFrame) -> pd.DataFrame:
    dt = df["start_datetime"]
    df["hour"] = dt.dt.hour
    df["dow"] = dt.dt.dayofweek  # 0=Mon
    df["is_weekend"] = df["dow"].isin([5, 6]).astype(int)
    df["month"] = dt.dt.month

    # Bengaluru peak windows derived empirically from this dataset's own
    # hour-of-day incident distribution (see notebooks/01_eda.ipynb)
    df["is_morning_peak"] = df["hour"].between(4, 8).astype(int)
    df["is_evening_peak"] = df["hour"].between(18, 22).astype(int)
    df["is_peak_hour"] = (df["is_morning_peak"] | df["is_evening_peak"]).astype(int)
    return df


def clean_categoricals(df: pd.DataFrame) -> pd.DataFrame:
    df["event_cause"] = df["event_cause"].str.strip().str.lower()
    # collapse near-duplicate label ("Debris" vs "debris")
    df["event_cause"] = df["event_cause"].replace({"debris": "debris"})
    df["corridor"] = df["corridor"].fillna("Non-corridor")
    df["priority"] = df["priority"].fillna("Low")
    df["requires_road_closure"] = df["requires_road_closure"].astype(bool)
    df["veh_type"] = df["veh_type"].fillna("unknown")
    return df


def select_columns(df: pd.DataFrame) -> pd.DataFrame:
    keep = [
        "id", "event_type", "event_cause", "latitude", "longitude",
        "address", "spatial_key", "zone_district", "junction_name", "corridor",
        "priority", "requires_road_closure", "veh_type",
        "start_datetime", "closed_datetime", "status",
        "duration_min", "duration_min_capped", "has_ground_truth_duration",
        "hour", "dow", "is_weekend", "month",
        "is_morning_peak", "is_evening_peak", "is_peak_hour",
    ]
    return df[keep].reset_index(drop=True)


def run_pipeline(raw_path: Path = RAW_PATH, out_path: Path = OUT_PATH) -> pd.DataFrame:
    df = load_raw(raw_path)
    n0 = len(df)
    df = parse_datetimes(df)
    df = clean_geo(df)
    n1 = len(df)
    df = build_spatial_key(df)
    df = compute_duration(df)
    n2 = len(df)
    df = add_temporal_features(df)
    df = clean_categoricals(df)
    df = select_columns(df)

    print(f"[clean_data] raw rows: {n0}")
    print(f"[clean_data] after geo filter: {n1} (-{n0 - n1})")
    print(f"[clean_data] after duration filter: {n2} (-{n1 - n2})")
    print(f"[clean_data] final rows: {len(df)}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)
    print(f"[clean_data] wrote {out_path}")
    return df


if __name__ == "__main__":
    run_pipeline()
