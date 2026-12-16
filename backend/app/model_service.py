"""Loads the trained model once and exposes prediction + explanation."""
from __future__ import annotations

import json
import logging
from pathlib import Path

import joblib
import numpy as np

from . import config
from .constants import SENTS
from .demo_data import train_demo_model
from .text import clean_text

log = logging.getLogger("smartinsight.model")

_NAME_MAP = {"positive": "Positive", "neutral": "Neutral", "negative": "Negative"}


class ModelService:
    def __init__(self) -> None:
        self.model = None
        self.vectorizer = None
        self.is_demo = False
        self.source = ""
        self.labels: list[str] = []

    # ------------------------------------------------------------------ load
    def load(self) -> None:
        real_model = config.MODELS_DIR / config.MODEL_FILE
        real_vec = config.MODELS_DIR / config.VECTORIZER_FILE

        if real_model.exists() and real_vec.exists():
            directory, self.is_demo = config.MODELS_DIR, False
        else:
            directory, self.is_demo = config.DEMO_MODELS_DIR, True
            if not (directory / config.MODEL_FILE).exists():
                log.warning(
                    "Real model not found in %s. Training a small DEMO model instead.",
                    config.MODELS_DIR,
                )
                train_demo_model(directory, config.MODEL_FILE, config.VECTORIZER_FILE)

        self.model = joblib.load(directory / config.MODEL_FILE)
        self.vectorizer = joblib.load(directory / config.VECTORIZER_FILE)
        self.source = str(directory)

        mapped = [_NAME_MAP.get(str(c).strip().lower()) for c in self.model.classes_]
        if any(m is None for m in mapped):
            raise RuntimeError(
                "The model classes must be named Positive, Neutral and Negative; "
                f"found {list(self.model.classes_)}."
            )
        self.labels = mapped
        log.info("Model loaded from %s (demo=%s)", self.source, self.is_demo)

    # --------------------------------------------------------------- predict
    def predict(self, texts: list[str], batch: int = 20000):
        """Return (labels, confidence 0-100, {label: probability 0-100})."""
        labels: list[str] = []
        confidence: list[np.ndarray] = []
        probs_parts: list[np.ndarray] = []

        for start in range(0, len(texts), batch):
            chunk = [clean_text(t) for t in texts[start:start + batch]]
            x = self.vectorizer.transform(chunk)
            p = self.model.predict_proba(x)
            idx = p.argmax(axis=1)
            labels.extend(self.labels[i] for i in idx)
            confidence.append(p.max(axis=1) * 100)
            probs_parts.append(p * 100)

        if not texts:
            return [], np.array([]), {s: np.array([]) for s in SENTS}

        probs = np.vstack(probs_parts)
        by_label = {s: np.zeros(len(texts)) for s in SENTS}
        for column, label in enumerate(self.labels):
            by_label[label] = probs[:, column]
        return labels, np.concatenate(confidence), by_label

    # --------------------------------------------------------------- explain
    def explain(self, text: str, label: str, top_n: int = 8) -> list[dict]:
        """Words that pushed the model towards (+) or away from (-) the predicted class."""
        if not hasattr(self.model, "coef_") or label not in self.labels:
            return []

        class_index = self.labels.index(label)
        coef = self.model.coef_
        weights = (coef[0] if class_index == 1 else -coef[0]) if coef.shape[0] == 1 else coef[class_index]

        x = self.vectorizer.transform([clean_text(text)]).tocoo()
        if x.nnz == 0:
            return []

        names = self.vectorizer.get_feature_names_out()
        items = [(str(names[c]), float(v * weights[c])) for c, v in zip(x.col, x.data)]
        items.sort(key=lambda t: t[1])
        picked = items[:top_n] + [i for i in items[-top_n:] if i not in items[:top_n]]
        return [{"word": w, "impact": round(v, 4)} for w, v in picked]

    def top_terms(self, n: int = 12) -> dict[str, list[dict]]:
        if not hasattr(self.model, "coef_") or self.model.coef_.shape[0] != len(self.labels):
            return {}
        names = self.vectorizer.get_feature_names_out()
        out = {}
        for i, label in enumerate(self.labels):
            top = np.argsort(self.model.coef_[i])[::-1][:n]
            out[label] = [{"word": str(names[j]), "weight": round(float(self.model.coef_[i][j]), 4)} for j in top]
        return out

    # ------------------------------------------------------------------ info
    def metrics(self) -> dict:
        path: Path = config.MODELS_DIR / config.METRICS_FILE
        if path.exists():
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                log.warning("Could not read %s, using defaults", path)
        return config.DEFAULT_METRICS

    def info(self) -> dict:
        return {
            "algorithm": type(self.model).__name__,
            "vectorizer": type(self.vectorizer).__name__,
            "classes": self.labels,
            "vocabulary_size": int(len(self.vectorizer.get_feature_names_out())),
            "is_demo": self.is_demo,
            "source": self.source,
            "metrics": self.metrics(),
            "top_terms": self.top_terms(),
            "limitation": config.LIMITATION,
        }


service = ModelService()
