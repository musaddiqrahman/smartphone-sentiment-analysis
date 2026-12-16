"""Turns an uploaded table into an Analysis: review-level and aspect-level predictions."""
from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from .constants import (
    C_ASPECTS, C_CONF, C_DATE, C_ID, C_PRODUCT, C_REVIEW, C_SENT, SENTS, prob_col,
)
from .model_service import ModelService
from .text import match_aspects, split_clauses

ASPECT_COLUMNS = ["id", "aspect", "sentiment", "confidence", "clause", "product", "date"]


@dataclass
class Analysis:
    id: str
    name: str
    created_at: str
    df: pd.DataFrame
    aspect_df: pd.DataFrame
    raw_columns: list[str]
    meta: dict = field(default_factory=dict)


def _parse_dates(series: pd.Series) -> pd.Series:
    try:
        parsed = pd.to_datetime(series, errors="coerce", utc=True, format="mixed")
    except (ValueError, TypeError):
        parsed = pd.to_datetime(series, errors="coerce", utc=True)
    return parsed.dt.tz_localize(None)


def suggest_columns(df: pd.DataFrame) -> dict:
    """Guess which columns hold the review text, the product and the date."""
    lowered = {c: str(c).lower() for c in df.columns}

    def by_name(words):
        return [c for c, name in lowered.items() if any(w in name for w in words)]

    text_cols = [c for c in df.columns if df[c].dtype == object or str(df[c].dtype).startswith(("str", "string"))]
    avg_len = {c: df[c].dropna().astype(str).str.len().mean() for c in text_cols}

    review = None
    named = [c for c in by_name(["review", "text", "comment", "content", "body", "feedback", "description"]) if c in avg_len]
    if named:
        review = max(named, key=lambda c: avg_len[c])
    elif avg_len:
        review = max(avg_len, key=avg_len.get)

    product = next((c for c in by_name(["product", "model", "phone", "device", "item", "asin", "title"]) if c != review), None)

    date = next((c for c in by_name(["date", "time", "created", "posted", "timestamp"]) if c != review), None)
    return {"review": review, "product": product, "date": date}


def build_analysis(
    raw: pd.DataFrame,
    *,
    name: str,
    review_col: str,
    product_col: str | None,
    date_col: str | None,
    service: ModelService,
) -> Analysis:
    if review_col not in raw.columns:
        raise ValueError(f"Review column '{review_col}' was not found in the file.")
    for label, col in (("Product", product_col), ("Date", date_col)):
        if col and col not in raw.columns:
            raise ValueError(f"{label} column '{col}' was not found in the file.")

    warnings: list[str] = []
    rows_uploaded = len(raw)
    raw_columns = [str(c) for c in raw.columns]

    df = raw.copy()
    df.columns = raw_columns
    review_text = df[review_col].astype("string").str.strip()
    keep = review_text.notna() & review_text.ne("")
    df = df.loc[keep].reset_index(drop=True)
    review_text = review_text.loc[keep].reset_index(drop=True)

    if df.empty:
        raise ValueError("No usable review text was found in that column.")
    if len(df) < rows_uploaded:
        warnings.append(f"{rows_uploaded - len(df):,} empty reviews were skipped.")

    df[C_ID] = np.arange(len(df))
    df[C_REVIEW] = review_text.astype(object)

    if product_col:
        prod = df[product_col].astype("string").str.strip()
        prod = prod.mask(prod.eq(""))
        df[C_PRODUCT] = prod.astype(object).where(prod.notna(), np.nan)
    else:
        df[C_PRODUCT] = np.nan

    has_date = False
    df[C_DATE] = pd.NaT
    if date_col:
        parsed = _parse_dates(df[date_col])
        if parsed.notna().mean() >= 0.5:
            df[C_DATE] = parsed
            has_date = True
            bad = int(parsed.isna().sum())
            if bad:
                warnings.append(f"{bad:,} rows had a date that could not be read; they are left out of time charts.")
        else:
            warnings.append(f"Most values in '{date_col}' are not dates, so time charts are turned off.")

    # ---- review-level prediction
    labels, confidence, probs = service.predict(df[C_REVIEW].tolist())
    df[C_SENT] = labels
    df[C_CONF] = confidence
    for s in SENTS:
        df[prob_col(s)] = probs[s]

    # ---- aspect-level prediction (clause by clause)
    clause_rows = []
    for review_id, text in zip(df[C_ID].tolist(), df[C_REVIEW].tolist()):
        for clause in split_clauses(text):
            aspects = match_aspects(clause)
            if aspects:
                clause_rows.append((review_id, clause, aspects))

    aspect_rows = []
    if clause_rows:
        c_labels, c_conf, _ = service.predict([r[1] for r in clause_rows])
        for (review_id, clause, aspects), label, conf in zip(clause_rows, c_labels, c_conf):
            for aspect in aspects:
                aspect_rows.append((review_id, aspect, label, float(conf), clause))

    aspect_df = pd.DataFrame(aspect_rows, columns=ASPECT_COLUMNS[:5])
    by_id = df.set_index(C_ID)
    aspect_df["product"] = aspect_df["id"].map(by_id[C_PRODUCT])
    aspect_df["date"] = aspect_df["id"].map(by_id[C_DATE])

    grouped = aspect_df.groupby("id")["aspect"].agg(lambda s: sorted(set(s))) if len(aspect_df) else pd.Series(dtype=object)
    df[C_ASPECTS] = [grouped.get(i, []) for i in df[C_ID]]

    meta = {
        "name": name,
        "rows_uploaded": rows_uploaded,
        "rows_analyzed": len(df),
        "review_column": review_col,
        "product_column": product_col,
        "date_column": date_col if has_date else None,
        "has_product": bool(product_col and df[C_PRODUCT].notna().any()),
        "has_date": has_date,
        "aspect_mentions": int(len(aspect_df)),
        "model_is_demo": service.is_demo,
        "warnings": warnings,
    }
    return Analysis(
        id=uuid.uuid4().hex[:12],
        name=name,
        created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        df=df,
        aspect_df=aspect_df,
        raw_columns=raw_columns,
        meta=meta,
    )
