"""Text cleaning, clause splitting, aspect detection and PII masking."""
from __future__ import annotations

import re

# Aspect = a part of the phone customers talk about. Keyword based, so it is
# fast and fully explainable. Edit freely: add words or whole new aspects.
ASPECT_KEYWORDS: dict[str, list[str]] = {
    "Battery": ["battery", "charging", "charge", "charger", "drain", "backup", "power"],
    "Camera": ["camera", "photo", "photos", "picture", "pictures", "selfie", "video", "lens"],
    "Display": ["display", "screen", "brightness", "touch", "resolution", "pixels"],
    "Performance": ["slow", "lag", "laggy", "freeze", "hang", "performance", "processor", "speed"],
    "Heating": ["heating", "overheat", "overheating", "hot", "temperature"],
    "Price": ["price", "expensive", "cost", "value", "money", "cheap", "affordable"],
    "Software": ["software", "update", "android", "ios", "bug", "bugs", "application", "app", "apps"],
    "Build Quality": ["build", "plastic", "metal", "glass", "durability", "durable", "broken", "damage", "scratch", "sturdy"],
    "Audio": ["speaker", "speakers", "sound", "audio", "volume", "microphone"],
    "Connectivity": ["signal", "network", "wifi", "wi-fi", "bluetooth", "sim", "4g", "5g"],
}

_ASPECT_RE = {
    name: re.compile(r"\b(?:" + "|".join(re.escape(k) for k in words) + r")\b", re.I)
    for name, words in ASPECT_KEYWORDS.items()
}

# Same cleaning as the model was trained with in the Streamlit app.
def clean_text(text: object) -> str:
    text = str(text).lower()
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"https?://\S+|www\.\S+", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


_SPLIT_RE = re.compile(
    r"(?<=[.!?;])\s+|\s*\b(?:but|however|although|though|whereas|yet)\b\s*|\s+while\s+",
    re.I,
)


def match_aspects(clause: str) -> list[str]:
    return [name for name, pattern in _ASPECT_RE.items() if pattern.search(clause)]


def _split_commas(part: str) -> list[str]:
    """Split a sentence at commas, but only where a new aspect starts.

    "The camera, battery and screen are great" stays in one piece (shared verdict);
    "The camera is great, the battery drains fast" becomes two clauses.
    """
    pieces = [p.strip() for p in part.split(",") if p.strip()]
    if len(pieces) < 2:
        return pieces
    clauses, current = [], pieces[0]
    for nxt in pieces[1:]:
        starts_new = (
            len(current.split()) >= 3
            and len(nxt.split()) >= 3
            and bool(set(match_aspects(nxt)) - set(match_aspects(current)))
        )
        if starts_new:
            clauses.append(current)
            current = nxt
        else:
            current = f"{current}, {nxt}"
    clauses.append(current)
    return clauses


def split_clauses(text: str) -> list[str]:
    """Split a review into short clauses so each opinion is scored on its own."""
    clauses = []
    for part in _SPLIT_RE.split(str(text)):
        part = (part or "").strip(" \t\r\n,;:-")
        if len(part) < 4:
            continue
        clauses.extend(c.strip(" ,;:-") for c in _split_commas(part) if len(c.strip(" ,;:-")) >= 4)
    return clauses


_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_PHONE = re.compile(r"(?<![\w])\+?\d[\d\s().-]{6,}\d(?![\w])")
_URL = re.compile(r"https?://\S+|www\.\S+")


def mask_pii(text: object) -> str:
    """Hide e-mail addresses, phone numbers and links before showing or exporting."""
    text = str(text)
    text = _EMAIL.sub("[email hidden]", text)
    text = _URL.sub("[link hidden]", text)
    text = _PHONE.sub("[phone hidden]", text)
    return text
