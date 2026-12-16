"""Global filters (product, sentiment, date range) shared by every analytics endpoint."""
from __future__ import annotations

from dataclasses import dataclass, field

import pandas as pd

from .analysis import Analysis
from .constants import C_DATE, C_ID, C_PRODUCT, C_SENT


@dataclass
class Filters:
    products: list[str] = field(default_factory=list)
    sentiments: list[str] = field(default_factory=list)
    date_from: pd.Timestamp | None = None
    date_to: pd.Timestamp | None = None


def apply_filters(analysis: Analysis, f: Filters) -> tuple[pd.DataFrame, pd.DataFrame]:
    df = analysis.df
    mask = pd.Series(True, index=df.index)

    if f.products:
        mask &= df[C_PRODUCT].isin(f.products)
    if f.sentiments:
        mask &= df[C_SENT].isin(f.sentiments)
    if f.date_from is not None:
        mask &= df[C_DATE] >= f.date_from
    if f.date_to is not None:
        mask &= df[C_DATE] < f.date_to + pd.Timedelta(days=1)

    filtered = df[mask]
    aspects = analysis.aspect_df
    if len(aspects):
        aspects = aspects[aspects["id"].isin(filtered[C_ID])]
    return filtered, aspects
