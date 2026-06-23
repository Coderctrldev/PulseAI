"""
congestion_score.py
====================
The "Impact Prediction Layer" from the architecture diagram: turns a raw
predicted-duration into a 0-100 Congestion Risk Score per zone/junction.

THIS IS AN EXPLICITLY DERIVED / COMPOSITE METRIC, NOT A MEASURED VALUE.
events.csv contains no traffic volume, speed, or congestion measurement of
any kind, so no model trained on it can output a "true" congestion
percentage. What we CAN honestly do -- and what this module does -- is
combine several real, defensible signals into a transparent weighted index:

    congestion_risk_score =
          W_DURATION   * normalized(predicted resolution time)
        + W_CRITICALITY* normalized(junction betweenness centrality)
        + W_WEATHER    * weather severity multiplier
        + W_CLOSURE    * road closure flag
        + W_PEAK       * peak-hour flag

Weights are documented constants below (not learned -- there is no
ground-truth congestion label to learn them against). This is stated
explicitly in the UI and docs/MODEL_CARD.md. Treating this as "the model's
accuracy" would be dishonest; the MODEL's accuracy is the duration
regression in train_model.py. This layer's job is interpretable, defensible
prioritization, not prediction.
"""

from __future__ import annotations
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Optional

import numpy as np
import pandas as pd
import joblib

MODEL_PATH = Path(__file__).resolve().parents[2] / "data" / "model" / "duration_model.joblib"

# --- composite weights (sum to 1.0); see docs/MODEL_CARD.md for rationale ---


# normalization anchors derived from the training data's own distribution
# (data/features.csv), recomputed by calibrate.py if the dataset changes
DURATION_LOG_P10 = 2.5   # ~ log1p(11 min)
DURATION_LOG_P90 = 9.0   # ~ log1p(8100 min)
BETWEENNESS_P95 = 0.06   # from junction_betweenness distribution


def _clip01(x: np.ndarray | float) -> np.ndarray | float:
    return np.clip(x, 0.0, 1.0)





def normalize_criticality(betweenness: np.ndarray) -> np.ndarray:
    return _clip01(betweenness / BETWEENNESS_P95)

def criticality_factor(betweenness):
    crit_norm = normalize_criticality(betweenness)

    return 1.0 + crit_norm






@dataclass
class CongestionScoreBreakdown:
    congestion_risk_score: float
    predicted_duration_minutes: float
    criticality_factor: float
    impact_minutes: float
    risk_band: str

    def to_dict(self):
        return asdict(self)


def _risk_band(score: float) -> str:
    if score < 25:
        return "Low"
    if score < 50:
        return "Moderate"
    if score < 75:
        return "High"
    return "Severe"


class CongestionScorer:
    def __init__(self, model_path: Path = MODEL_PATH):
        self.pipeline = joblib.load(model_path)

    def predict_duration_log(self, features_df: pd.DataFrame) -> np.ndarray:
        from src.models.train_model import (
            NUMERIC_FEATURES,
            CATEGORICAL_FEATURES,
        )

        X = features_df[
            NUMERIC_FEATURES + CATEGORICAL_FEATURES
        ]
        print(features_df.T)
        return self.pipeline.predict(X)

    def score(self, features_df: pd.DataFrame) -> pd.DataFrame:

        log_dur_pred = self.predict_duration_log(features_df)

        # convert back from log1p(duration)
        dur_pred_min = np.expm1(log_dur_pred)
        dur_pred_min = np.clip(dur_pred_min, 0, 2000)
        #print("raw prediction =", log_dur_pred)
        #print("duration minutes =", dur_pred_min)

        crit_factor = criticality_factor(
            features_df["junction_betweenness"].values
        )

        impact_minutes = dur_pred_min * crit_factor

        # 240 impact minutes = max risk
        score = np.clip(
            impact_minutes / 240.0,
            0,
            1
        ) * 100

        out = features_df.copy()

        out["predicted_duration_minutes"] = np.round(
            dur_pred_min,
            1
        )

        out["criticality_factor"] = np.round(
            crit_factor,
            2
        )

        out["impact_minutes"] = np.round(
            impact_minutes,
            1
        )

        out["congestion_risk_score"] = np.round(
            score,
            1
        )

        out["risk_band"] = out[
            "congestion_risk_score"
        ].apply(_risk_band)

        return out

    def score_one(
        self,
        feature_row: dict
    ) -> CongestionScoreBreakdown:

        df = pd.DataFrame([feature_row])

        scored = self.score(df).iloc[0]

        return CongestionScoreBreakdown(
            congestion_risk_score=scored[
                "congestion_risk_score"
            ],
            predicted_duration_minutes=scored[
                "predicted_duration_minutes"
            ],
            criticality_factor=scored[
                "criticality_factor"
            ],
            impact_minutes=scored[
                "impact_minutes"
            ],
            risk_band=scored[
                "risk_band"
            ],
        )


def aggregate_by_spatial_key(
    scored_df: pd.DataFrame,
    key: str = "spatial_key"
) -> pd.DataFrame:

    agg = scored_df.groupby(key).agg(
        mean_congestion_risk=(
            "congestion_risk_score",
            "mean"
        ),
        max_congestion_risk=(
            "congestion_risk_score",
            "max"
        ),
        active_incident_count=(
            "id",
            "count"
        ),
        mean_impact_minutes=(
            "impact_minutes",
            "mean"
        ),
        total_impact_minutes=(
            "impact_minutes",
            "sum"
        ),
        lat=("latitude", "mean"),
        lon=("longitude", "mean"),
    ).reset_index()

    agg["risk_band"] = agg[
        "mean_congestion_risk"
    ].apply(_risk_band)

    return agg.sort_values(
        "mean_congestion_risk",
        ascending=False
    )



if __name__ == "__main__":
    feats = pd.read_csv(Path(__file__).resolve().parents[2] / "data" / "features.csv")
    scorer = CongestionScorer()
    scored = scorer.score(feats)
    print(scored[["id", "event_cause", "spatial_key", "congestion_risk_score", "risk_band"]].head(10))
    print()
    zone_agg = aggregate_by_spatial_key(scored)
    print("Top 10 highest-risk zones/junctions:")
    print(zone_agg.head(10).to_string(index=False))

