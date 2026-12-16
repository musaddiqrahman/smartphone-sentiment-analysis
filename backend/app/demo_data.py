"""Synthetic demo data and a tiny stand-in model.

Used only so the project runs end to end without your real files: it trains a
small model when your real one is missing and generates a sample CSV to try the
dashboard. None of this is real customer data.
"""
from __future__ import annotations

from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

from .text import clean_text

PHRASES: dict[str, dict[str, list[str]]] = {
    "Battery": {
        "pos": ["the battery easily lasts a full day", "battery life is excellent", "charging is super fast", "great battery backup"],
        "neg": ["the battery drains very quickly", "battery life is terrible", "charging is painfully slow", "poor battery backup"],
        "neu": ["the battery is average", "battery life is okay"],
    },
    "Camera": {
        "pos": ["the camera takes stunning photos", "the selfie camera is superb", "video quality is amazing", "the camera is sharp and clear"],
        "neg": ["the camera is awful in low light", "photos come out blurry", "the selfie camera is disappointing", "video recording is shaky and poor"],
        "neu": ["the camera is decent", "photos are acceptable"],
    },
    "Display": {
        "pos": ["the screen is gorgeous and bright", "the display is crisp and vivid", "touch response is smooth", "brightness is excellent outdoors"],
        "neg": ["the screen is dim and washed out", "the display has annoying flickering", "touch response is laggy and bad", "brightness is too low outside"],
        "neu": ["the display is fine", "the screen is average"],
    },
    "Performance": {
        "pos": ["performance is blazing fast", "the processor handles games smoothly", "no lag at all", "speed is impressive"],
        "neg": ["performance is slow and frustrating", "the phone freezes constantly", "there is constant lag", "it hangs when I open apps"],
        "neu": ["performance is okay for daily use", "speed is acceptable"],
    },
    "Heating": {
        "pos": ["no heating issues even while gaming", "the temperature stays low", "it never overheats"],
        "neg": ["the phone gets hot very quickly", "it overheats while charging", "heating is a serious problem"],
        "neu": ["it gets slightly warm sometimes, a bit hot but fine"],
    },
    "Price": {
        "pos": ["great value for the money", "the price is very affordable", "worth every penny, cheap for what you get"],
        "neg": ["too expensive for what it offers", "not worth the price", "poor value for money"],
        "neu": ["the price is fair", "cost is about average"],
    },
    "Software": {
        "pos": ["the software is clean and smooth", "updates arrive on time", "the android experience is excellent"],
        "neg": ["the software is full of bugs", "the update broke my apps", "too many annoying bugs in android"],
        "neu": ["the software is okay", "updates are average"],
    },
    "Build Quality": {
        "pos": ["the build feels premium", "the glass and metal look durable", "sturdy and well made"],
        "neg": ["the plastic feels cheap and fragile", "it got a scratch within days", "the build quality is poor, broken after a month"],
        "neu": ["the build is acceptable", "the design is plain"],
    },
    "Audio": {
        "pos": ["the speakers sound rich and loud", "audio is crystal clear", "the microphone picks up my voice well"],
        "neg": ["the speaker sounds tinny and weak", "the microphone is terrible on calls", "volume is too low and sound is muffled"],
        "neu": ["the sound is average", "the speaker is okay"],
    },
    "Connectivity": {
        "pos": ["the signal is strong everywhere", "wifi and bluetooth connect instantly", "5g network is fast and stable"],
        "neg": ["the signal keeps dropping", "wifi disconnects all the time", "the sim network is unreliable"],
        "neu": ["the network is okay", "bluetooth works as expected"],
    },
}

GENERIC = {
    "pos": ["overall I love this phone", "highly recommended", "very happy with this purchase"],
    "neg": ["overall a big disappointment", "I regret buying it", "would not recommend"],
    "neu": ["it is an okay phone", "nothing special either way"],
}

# Positive bias (+) or negative bias (-) per product and aspect.
PROFILES: dict[str, dict[str, float]] = {
    "Nova X2": {"Camera": 1.0, "Display": 0.8, "Performance": 0.6, "Battery": -0.2, "Price": -0.4},
    "Nova X2 Lite": {"Price": 1.1, "Battery": 0.5, "Camera": -0.5, "Performance": -0.1},
    "Pixelon 9": {"Camera": 1.3, "Software": 1.0, "Price": -0.8, "Heating": -0.3},
    "Orbit S5": {"Display": 1.1, "Audio": 0.7, "Battery": -0.7, "Heating": -0.8},
    "Zenith Pro": {"Performance": 1.2, "Build Quality": 0.9, "Price": -1.0, "Battery": 0.2},
    "Aero Go": {"Price": 1.0, "Battery": 0.8, "Build Quality": -0.8, "Camera": -0.6},
    "Lumia Edge": {"Display": 0.9, "Connectivity": -0.9, "Software": -0.5},
    "Terra M3": {"Build Quality": 1.2, "Battery": 1.0, "Camera": -0.3, "Software": 0.2},
}
PRODUCT_WEIGHTS = [0.20, 0.10, 0.17, 0.12, 0.12, 0.09, 0.10, 0.10]

SENT_RATING = {"pos": 5, "neu": 3, "neg": 1}


def _sigmoid(x: float) -> float:
    return 1.0 / (1.0 + np.exp(-x))


def make_demo_reviews(n: int = 900, seed: int = 7, end: str = "2026-11-30", days: int = 120) -> pd.DataFrame:
    """Sample reviews with a planted trend: Nova X2 battery complaints rise in the last 30 days."""
    rng = np.random.default_rng(seed)
    names = list(PROFILES)
    aspects = list(PHRASES)
    end_ts = pd.Timestamp(end)
    start_ts = end_ts - pd.Timedelta(days=days - 1)
    rows = []

    for _ in range(n):
        product = str(rng.choice(names, p=np.array(PRODUCT_WEIGHTS) / sum(PRODUCT_WEIGHTS)))
        day = int(rng.integers(0, days))
        k = int(rng.choice([1, 2, 3], p=[0.30, 0.45, 0.25]))
        chosen = [str(a) for a in rng.choice(aspects, size=k, replace=False)]
        if product == "Nova X2" and day >= days - 30 and "Battery" not in chosen and rng.random() < 0.4:
            chosen[0] = "Battery"  # planted issue: battery comes up more often too
        sentiments, clauses = [], []

        for aspect in chosen:
            bias = PROFILES[product].get(aspect, 0.0)
            if product == "Nova X2" and aspect == "Battery" and day >= days - 30:
                bias = -2.2  # the planted emerging issue
            if rng.random() < 0.12:
                s = "neu"
            else:
                s = "pos" if rng.random() < _sigmoid(bias * 1.7 + 0.35) else "neg"
            sentiments.append(s)
            clauses.append(str(rng.choice(PHRASES[aspect][s])))

        if rng.random() < 0.18:
            s = "pos" if sum(x == "pos" for x in sentiments) >= sum(x == "neg" for x in sentiments) else "neg"
            sentiments.append(s)
            clauses.append(str(rng.choice(GENERIC[s])))

        text = clauses[0][0].upper() + clauses[0][1:]
        for prev, cur, clause in zip(sentiments, sentiments[1:], clauses[1:]):
            glue = " but " if prev != cur else str(rng.choice([". ", ", "]))
            text += glue + (clause if glue.strip() not in {".", ""} else clause[0].upper() + clause[1:])
        text += "."

        if rng.random() < 0.015:
            text += " Email me at jane.doe@example.com or call +1 555 123 4567 for details."

        rating = int(round(np.mean([SENT_RATING[x] for x in sentiments])))
        rows.append({
            "review_text": text,
            "product": product,
            "date": (start_ts + pd.Timedelta(days=day)).strftime("%Y-%m-%d"),
            "rating": rating,
        })

    return pd.DataFrame(rows).sort_values("date").reset_index(drop=True)


def _training_set(seed: int = 3) -> tuple[list[str], list[str]]:
    rng = np.random.default_rng(seed)
    prefixes = ["", "honestly ", "i think ", "really ", "to be fair "]
    suffixes = ["", " after one week", " for me", " so far"]
    texts, labels = [], []
    label_of = {"pos": "Positive", "neu": "Neutral", "neg": "Negative"}

    pools = [v for aspect in PHRASES.values() for v in [aspect]] + [GENERIC]
    for pool in pools:
        for s, phrases in pool.items():
            for phrase in phrases:
                for _ in range(6):
                    texts.append(clean_text(rng.choice(prefixes) + phrase + rng.choice(suffixes)))
                    labels.append(label_of[s])
    return texts, labels


def train_demo_model(out_dir: Path, model_name: str, vectorizer_name: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    texts, labels = _training_set()
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)
    x = vectorizer.fit_transform(texts)
    model = LogisticRegression(max_iter=3000, C=4.0)
    model.fit(x, labels)
    joblib.dump(model, out_dir / model_name)
    joblib.dump(vectorizer, out_dir / vectorizer_name)
