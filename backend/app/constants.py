"""Shared names used by the analysis builder and the analytics functions."""
from __future__ import annotations

SENTS = ["Positive", "Neutral", "Negative"]

# Internal column names. Everything the user uploaded keeps its original name.
C_ID = "__id"
C_REVIEW = "__review"
C_PRODUCT = "__product"
C_DATE = "__date"
C_SENT = "__sentiment"
C_CONF = "__confidence"
C_ASPECTS = "__aspects"


def prob_col(sentiment: str) -> str:
    return f"__p_{sentiment}"


INTERNAL_PREFIX = "__"
