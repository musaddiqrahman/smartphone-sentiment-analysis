"""Central configuration. Every setting can be overridden with an environment variable."""
from __future__ import annotations

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent

# ---------------------------------------------------------------------------
# Model files. By default the backend looks for <project root>/models, which is
# the same folder your Streamlit app used. Put this "backend" folder inside
# D:\smartphone_sentiment_analysis and it finds your trained model by itself.
# ---------------------------------------------------------------------------
MODELS_DIR = Path(os.getenv("SMARTINSIGHT_MODELS_DIR", PROJECT_ROOT / "models"))
MODEL_FILE = os.getenv("SMARTINSIGHT_MODEL_FILE", "final_logistic_regression_model.pkl")
VECTORIZER_FILE = os.getenv("SMARTINSIGHT_VECTORIZER_FILE", "final_tfidf_vectorizer.pkl")
METRICS_FILE = "model_metrics.json"  # optional: overrides the numbers below

# A tiny stand-in model is trained here only when your real model is missing,
# so the app can still start. The API reports it as is_demo = true.
DEMO_MODELS_DIR = BACKEND_DIR / "demo_models"

CACHE_DIR = BACKEND_DIR / ".cache"
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"

MAX_UPLOAD_MB = int(os.getenv("SMARTINSIGHT_MAX_UPLOAD_MB", "50"))
MAX_ROWS = int(os.getenv("SMARTINSIGHT_MAX_ROWS", "200000"))
LOW_CONFIDENCE = float(os.getenv("SMARTINSIGHT_LOW_CONFIDENCE", "60"))

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "SMARTINSIGHT_CORS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]

# Numbers from your own evaluation (same values your Streamlit app showed).
DEFAULT_METRICS = {
    "accuracy": 84.91,
    "macro_f1": 0.7082,
    "test_reviews": 4785,
    "report": [
        {"sentiment": "Negative", "precision": 0.83, "recall": 0.78, "f1": 0.81, "support": 1271},
        {"sentiment": "Neutral", "precision": 0.39, "recall": 0.40, "f1": 0.39, "support": 406},
        {"sentiment": "Positive", "precision": 0.91, "recall": 0.94, "f1": 0.93, "support": 3108},
    ],
}

LIMITATION = (
    "Training sentiment labels were derived from star ratings, not annotated by human "
    "reviewers. Neutral classification is weaker than Positive and Negative. "
    "Predictions are estimates, not guaranteed facts."
)
