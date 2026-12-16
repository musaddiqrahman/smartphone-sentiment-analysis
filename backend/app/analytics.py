"""All dashboard calculations. Pure functions: DataFrame in, plain Python out."""
from __future__ import annotations

import io

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer

from .config import LOW_CONFIDENCE
from .constants import (
    C_ASPECTS, C_CONF, C_DATE, C_ID, C_PRODUCT, C_REVIEW, C_SENT, INTERNAL_PREFIX, SENTS, prob_col,
)
from .text import clean_text, mask_pii


# --------------------------------------------------------------------- helpers
def _pct(part: float, whole: float) -> float:
    return round(part / whole * 100, 1) if whole else 0.0


def _net(pos: float, neg: float, total: float) -> float:
    return round((pos - neg) / total * 100, 1) if total else 0.0


def sentiment_counts(df: pd.DataFrame) -> dict[str, int]:
    vc = df[C_SENT].value_counts()
    return {s: int(vc.get(s, 0)) for s in SENTS}


def _trim(text: str, limit: int = 220) -> str:
    text = mask_pii(text)
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


# -------------------------------------------------------------------- overview
def confidence_curves(df: pd.DataFrame, lo: float = 30, hi: float = 100, bins: int = 14) -> list[dict]:
    edges = np.linspace(lo, hi, bins + 1)
    centers = (edges[:-1] + edges[1:]) / 2
    rows = [{"x": round(float(c), 1)} for c in centers]
    for s in SENTS:
        values = np.clip(df.loc[df[C_SENT] == s, C_CONF].to_numpy(dtype=float), lo, hi - 1e-9)
        hist, _ = np.histogram(values, bins=edges)
        total = hist.sum()
        for row, h in zip(rows, hist):
            row[s] = round(float(h / total * 100), 2) if total else 0.0
    return rows


def overview(df: pd.DataFrame, aspect_df: pd.DataFrame, has_product: bool, has_date: bool) -> dict:
    total = len(df)
    counts = sentiment_counts(df)
    net = _net(counts["Positive"], counts["Negative"], total)
    low = int((df[C_CONF] < LOW_CONFIDENCE).sum()) if total else 0
    dates = df[C_DATE].dropna()

    result = {
        "total": total,
        "counts": counts,
        "percent": {s: _pct(counts[s], total) for s in SENTS},
        "net": net,
        "avg_confidence": round(float(df[C_CONF].mean()), 1) if total else 0.0,
        "low_confidence_count": low,
        "low_confidence_share": _pct(low, total),
        "low_confidence_threshold": LOW_CONFIDENCE,
        "confidence_curves": confidence_curves(df) if total else [],
        "date_range": {"min": dates.min().date().isoformat(), "max": dates.max().date().isoformat()} if len(dates) else None,
    }
    result["insights"] = build_insights(df, aspect_df, result, has_product, has_date)
    return result


def build_insights(df, aspect_df, summary, has_product, has_date) -> list[dict]:
    insights: list[dict] = []
    total = summary["total"]
    if not total:
        return insights

    net = summary["net"]
    mood = (
        "strongly favourable" if net >= 50 else
        "generally favourable" if net >= 20 else
        "mixed" if net > -20 else
        "largely unfavourable"
    )
    insights.append({
        "kind": "mood", "title": f"Customer mood is {mood}",
        "text": f"{summary['percent']['Positive']}% positive vs {summary['percent']['Negative']}% negative reviews (net score {net:+.1f}).",
    })

    table = aspects_table(df, aspect_df)
    worst = next((r for r in table if r["negative"] > 0), None)
    if worst:
        insights.append({
            "kind": "issue", "title": f"{worst['aspect']} is the most criticised aspect",
            "text": f"{worst['negative']:,} negative mentions, found in {worst['review_share']}% of all reviews.",
        })

    if has_date:
        em = emerging(df, aspect_df)
        if em.get("available"):
            for alert in em["alerts"][:2]:
                insights.append({"kind": "alert", "title": alert["title"], "text": alert["text"]})

    if has_product:
        products = products_table(df, aspect_df, min_reviews=5)
        if len(products) >= 2:
            best, weakest = products[0], products[-1]
            insights.append({
                "kind": "product", "title": f"{best['product']} is the best received model",
                "text": f"Net {best['net']:+.1f} versus {weakest['net']:+.1f} for {weakest['product']} (products with 5+ reviews).",
            })

    insights.append({
        "kind": "confidence", "title": f"{summary['low_confidence_count']:,} predictions need a human check",
        "text": f"Average model confidence is {summary['avg_confidence']}%. {summary['low_confidence_share']}% of reviews are below {summary['low_confidence_threshold']:.0f}%; see Review Explorer to inspect them.",
    })
    return insights


# ----------------------------------------------------------------------- trend
def trend(df: pd.DataFrame) -> dict:
    d = df.dropna(subset=[C_DATE])
    if len(d) < 10:
        return {"available": False, "points": [], "granularity": None}

    span = (d[C_DATE].max() - d[C_DATE].min()).days
    freq, label = ("D", "daily") if span <= 60 else ("W", "weekly") if span <= 540 else ("MS", "monthly")

    grouped = d.groupby([pd.Grouper(key=C_DATE, freq=freq), C_SENT]).size().unstack(fill_value=0)
    for s in SENTS:
        if s not in grouped.columns:
            grouped[s] = 0
    full = pd.date_range(grouped.index.min(), grouped.index.max(), freq=freq)
    grouped = grouped.reindex(full, fill_value=0)[SENTS]
    total = grouped.sum(axis=1)

    with np.errstate(divide="ignore", invalid="ignore"):
        pos = (grouped["Positive"] / total * 100).where(total > 0)
        neg = (grouped["Negative"] / total * 100).where(total > 0)
        neu = (grouped["Neutral"] / total * 100).where(total > 0)

    def smooth(series: pd.Series) -> pd.Series:
        return series.rolling(3, center=True, min_periods=1).mean()

    frame = pd.DataFrame({
        "total": total, "Positive": grouped["Positive"], "Neutral": grouped["Neutral"], "Negative": grouped["Negative"],
        "pos_pct": smooth(pos), "neu_pct": smooth(neu), "neg_pct": smooth(neg),
    })
    frame["net"] = frame["pos_pct"] - frame["neg_pct"]

    points = []
    for ts, row in frame.iterrows():
        points.append({
            "date": ts.date().isoformat(), "total": int(row["total"]),
            "Positive": int(row["Positive"]), "Neutral": int(row["Neutral"]), "Negative": int(row["Negative"]),
            "pos_pct": None if pd.isna(row["pos_pct"]) else round(float(row["pos_pct"]), 1),
            "neu_pct": None if pd.isna(row["neu_pct"]) else round(float(row["neu_pct"]), 1),
            "neg_pct": None if pd.isna(row["neg_pct"]) else round(float(row["neg_pct"]), 1),
            "net": None if pd.isna(row["net"]) else round(float(row["net"]), 1),
        })
    return {"available": True, "granularity": label, "points": points}


# -------------------------------------------------------------------- products
def products_table(df: pd.DataFrame, aspect_df: pd.DataFrame, min_reviews: int = 1) -> list[dict]:
    d = df[df[C_PRODUCT].notna()]
    rows = []
    for product, group in d.groupby(C_PRODUCT):
        n = len(group)
        if n < min_reviews:
            continue
        counts = sentiment_counts(group)
        a = aspect_df[aspect_df["product"] == product] if len(aspect_df) else aspect_df
        neg = a[a["sentiment"] == "Negative"]["aspect"].value_counts() if len(a) else pd.Series(dtype=int)
        pos = a[a["sentiment"] == "Positive"]["aspect"].value_counts() if len(a) else pd.Series(dtype=int)
        rows.append({
            "product": str(product), "total": n, "counts": counts,
            "pos": _pct(counts["Positive"], n), "neu": _pct(counts["Neutral"], n), "neg": _pct(counts["Negative"], n),
            "net": _net(counts["Positive"], counts["Negative"], n),
            "avg_confidence": round(float(group[C_CONF].mean()), 1),
            "top_complaint": {"aspect": str(neg.index[0]), "mentions": int(neg.iloc[0])} if len(neg) else None,
            "top_praise": {"aspect": str(pos.index[0]), "mentions": int(pos.iloc[0])} if len(pos) else None,
        })
    rows.sort(key=lambda r: (-r["net"], -r["total"]))
    return rows


def compare_products(aspect_df: pd.DataFrame, products: list[str], min_mentions: int = 3) -> dict:
    series, mentions_total = [], {}
    for product in products:
        a = aspect_df[aspect_df["product"] == product] if len(aspect_df) else aspect_df
        scores = {}
        for aspect, group in (a.groupby("aspect") if len(a) else []):
            n = len(group)
            pos = int((group["sentiment"] == "Positive").sum())
            neg = int((group["sentiment"] == "Negative").sum())
            net = _net(pos, neg, n)
            scores[str(aspect)] = {"mentions": n, "positive": pos, "negative": neg, "net": net, "score": round((net + 100) / 2, 1)}
            mentions_total[str(aspect)] = mentions_total.get(str(aspect), 0) + n
        series.append({"product": product, "scores": scores})

    aspects = [a for a, _ in sorted(mentions_total.items(), key=lambda kv: -kv[1])
               if any(s["scores"].get(a, {}).get("mentions", 0) >= min_mentions for s in series)]

    edges = []
    if len(series) >= 2:
        first, second = series[0]["scores"], series[1]["scores"]
        for aspect in aspects:
            if aspect in first and aspect in second and first[aspect]["mentions"] >= min_mentions and second[aspect]["mentions"] >= min_mentions:
                edges.append({"aspect": aspect, "a_net": first[aspect]["net"], "b_net": second[aspect]["net"],
                              "diff": round(first[aspect]["net"] - second[aspect]["net"], 1)})
        edges.sort(key=lambda e: -e["diff"])
    return {"aspects": aspects, "series": series, "edges": edges, "min_mentions": min_mentions}


# --------------------------------------------------------------------- aspects
def aspects_table(df: pd.DataFrame, aspect_df: pd.DataFrame, with_quotes: bool = False) -> list[dict]:
    total_reviews = len(df)
    if not len(aspect_df) or not total_reviews:
        return []

    rows = []
    for aspect, group in aspect_df.groupby("aspect"):
        n = len(group)
        counts = {s: int((group["sentiment"] == s).sum()) for s in SENTS}
        neg_reviews = group.loc[group["sentiment"] == "Negative", "id"].nunique()
        row = {
            "aspect": str(aspect), "mentions": n,
            "positive": counts["Positive"], "neutral": counts["Neutral"], "negative": counts["Negative"],
            "net": _net(counts["Positive"], counts["Negative"], n),
            "negative_rate": _pct(counts["Negative"], n),
            "review_share": _pct(group["id"].nunique(), total_reviews),
            # If every review with a negative comment on this aspect were fixed, net sentiment would rise by about this many points.
            "recoverable_points": _pct(neg_reviews, total_reviews),
        }
        if with_quotes:
            def pick(sentiment, k):
                sub = group[group["sentiment"] == sentiment].sort_values("confidence", ascending=False).drop_duplicates("clause").head(k)
                return [{"text": _trim(c), "product": None if pd.isna(p) else str(p), "confidence": round(float(cf), 1)}
                        for c, p, cf in zip(sub["clause"], sub["product"], sub["confidence"])]
            row["quotes"] = {"negative": pick("Negative", 2), "positive": pick("Positive", 1)}
        rows.append(row)

    rows.sort(key=lambda r: (-r["recoverable_points"], -r["mentions"]))
    return rows


def aspect_product_matrix(df: pd.DataFrame, aspect_df: pd.DataFrame, top_products: int = 10) -> dict:
    if not len(aspect_df):
        return {"products": [], "aspects": [], "negative": [], "totals": [], "negative_rate": []}
    top = df[C_PRODUCT].value_counts().head(top_products).index.tolist()
    a = aspect_df[aspect_df["product"].isin(top)]
    if a.empty:
        return {"products": [], "aspects": [], "negative": [], "totals": [], "negative_rate": []}

    aspects = a["aspect"].value_counts().index.tolist()
    products = [p for p in top if (a["product"] == p).any()]
    neg = a[a["sentiment"] == "Negative"].groupby(["product", "aspect"]).size()
    tot = a.groupby(["product", "aspect"]).size()

    negative = [[int(neg.get((p, x), 0)) for x in aspects] for p in products]
    totals = [[int(tot.get((p, x), 0)) for x in aspects] for p in products]
    rate = [[_pct(n, t) for n, t in zip(nr, tr)] for nr, tr in zip(negative, totals)]
    return {"products": [str(p) for p in products], "aspects": aspects, "negative": negative, "totals": totals, "negative_rate": rate}


# ----------------------------------------------------------------------- words
def word_frequencies(df: pd.DataFrame, top: int = 20) -> dict:
    texts = [clean_text(t) for t in df[C_REVIEW].tolist()]
    out = {"unigrams": [], "bigrams": [], "documents": len(texts)}
    if len(texts) < 3:
        return out

    for key, ngram, min_df in (("unigrams", (1, 1), 2), ("bigrams", (2, 2), 3)):
        try:
            vec = CountVectorizer(stop_words="english", ngram_range=ngram, min_df=min(min_df, len(texts)),
                                  token_pattern=r"(?u)\b[a-zA-Z]{3,}\b", max_features=3000)
            matrix = vec.fit_transform(texts)
        except ValueError:  # empty vocabulary
            continue
        counts = np.asarray(matrix.sum(axis=0)).ravel()
        order = np.argsort(counts)[::-1][:top]
        names = vec.get_feature_names_out()
        out[key] = [{"word": str(names[i]), "count": int(counts[i])} for i in order]
    return out


# -------------------------------------------------------------------- emerging
def emerging(df: pd.DataFrame, aspect_df: pd.DataFrame, window_days: int | None = None) -> dict:
    """Compare the latest period with the one before it and flag rising complaints."""
    d = df.dropna(subset=[C_DATE])
    if len(d) < 20:
        return {"available": False, "reason": "Needs at least 20 reviews with a valid date."}

    end = d[C_DATE].max().normalize()
    span = (end - d[C_DATE].min().normalize()).days
    if span < 6:
        return {"available": False, "reason": "The date range is too short to compare periods."}

    w = window_days or int(min(30, max(7, span // 4)))
    w = max(3, min(w, span // 2))
    recent_start = end - pd.Timedelta(days=w - 1)
    prev_start = recent_start - pd.Timedelta(days=w)

    in_recent = (d[C_DATE] >= recent_start)
    in_prev = (d[C_DATE] >= prev_start) & (d[C_DATE] < recent_start)
    n_recent, n_prev = int(in_recent.sum()), int(in_prev.sum())
    if n_recent < 5 or n_prev < 5:
        return {"available": False, "reason": "Not enough reviews in one of the two periods."}

    neg_recent = _pct((d.loc[in_recent, C_SENT] == "Negative").sum(), n_recent)
    neg_prev = _pct((d.loc[in_prev, C_SENT] == "Negative").sum(), n_prev)

    windows = {
        "days": w,
        "recent": {"from": recent_start.date().isoformat(), "to": end.date().isoformat(), "reviews": n_recent},
        "previous": {"from": prev_start.date().isoformat(), "to": (recent_start - pd.Timedelta(days=1)).date().isoformat(), "reviews": n_prev},
    }

    alerts = []
    change = round(neg_recent - neg_prev, 1)
    if change >= 5:
        alerts.append({"level": "warning", "title": "Negative reviews are rising",
                       "text": f"{neg_recent}% of reviews in the last {w} days are negative, up from {neg_prev}% in the {w} days before."})
    elif change <= -5:
        alerts.append({"level": "good", "title": "Negative reviews are falling",
                       "text": f"{neg_recent}% of reviews in the last {w} days are negative, down from {neg_prev}% before."})

    def score(frame, group_cols, n_recent_map, n_prev_map):
        neg = frame[frame["sentiment"] == "Negative"].dropna(subset=["date"])
        rec = neg[neg["date"] >= recent_start].groupby(group_cols).size()
        prv = neg[(neg["date"] >= prev_start) & (neg["date"] < recent_start)].groupby(group_cols).size()
        rows = []
        for key in set(rec.index) | set(prv.index):
            r, p = int(rec.get(key, 0)), int(prv.get(key, 0))
            nr, np_ = n_recent_map(key), n_prev_map(key)
            if nr < 5 or np_ < 5:
                continue
            rate_r, rate_p = r / nr * 100, p / np_ * 100
            diff = rate_r - rate_p
            status = "stable"
            if r >= 4 and diff >= 2 and (p == 0 or rate_r >= 1.5 * rate_p):
                status = "rising"
            elif p >= 4 and diff <= -2 and rate_r <= 0.6 * rate_p:
                status = "falling"
            rows.append({"key": key, "recent": r, "previous": p, "recent_rate": round(rate_r, 1),
                         "previous_rate": round(rate_p, 1), "change_points": round(diff, 1), "status": status})
        rows.sort(key=lambda x: -x["change_points"])
        return rows

    asp = aspect_df.copy()
    aspect_rows = []
    if len(asp):
        aspect_rows = [
            {"aspect": str(r["key"]), **{k: v for k, v in r.items() if k != "key"}}
            for r in score(asp, "aspect", lambda k: n_recent, lambda k: n_prev)
        ]

    product_rows = []
    if len(asp) and d[C_PRODUCT].notna().any():
        per_recent = d[in_recent].groupby(C_PRODUCT).size()
        per_prev = d[in_prev].groupby(C_PRODUCT).size()
        raw = score(asp.dropna(subset=["product"]), ["product", "aspect"],
                    lambda k: int(per_recent.get(k[0], 0)), lambda k: int(per_prev.get(k[0], 0)))
        product_rows = [
            {"product": str(r["key"][0]), "aspect": str(r["key"][1]), **{k: v for k, v in r.items() if k != "key"}}
            for r in raw if r["status"] == "rising"
        ][:10]

    for row in product_rows[:2]:
        alerts.append({"level": "warning", "title": f"{row['aspect']} complaints rising for {row['product']}",
                       "text": f"Negative {row['aspect'].lower()} comments went from {row['previous_rate']} to {row['recent_rate']} per 100 reviews (last {w} days vs the {w} before)."})
    if not product_rows:
        for row in [r for r in aspect_rows if r["status"] == "rising"][:2]:
            alerts.append({"level": "warning", "title": f"{row['aspect']} complaints are rising",
                           "text": f"Negative comments went from {row['previous_rate']} to {row['recent_rate']} per 100 reviews (last {w} days vs the {w} before)."})

    return {
        "available": True, "windows": windows,
        "negative_share": {"recent": neg_recent, "previous": neg_prev, "change_points": change},
        "alerts": alerts, "aspects": aspect_rows, "product_aspects": product_rows,
    }


# --------------------------------------------------------------------- reviews
def review_page(df: pd.DataFrame, *, page: int, page_size: int, sort: str | None, q: str | None,
                aspect: str | None, queue: bool, mask: bool, threshold: float) -> dict:
    d = df
    if queue:
        d = d[d[C_CONF] < threshold]
    if q:
        d = d[d[C_REVIEW].str.contains(q, case=False, regex=False, na=False)]
    if aspect:
        d = d[d[C_ASPECTS].apply(lambda items: aspect in items)]

    orders = {
        "confidence_asc": (C_CONF, True), "confidence_desc": (C_CONF, False),
        "date_desc": (C_DATE, False), "date_asc": (C_DATE, True),
    }
    default = orders["confidence_asc"] if queue else orders["date_desc"]
    column, ascending = orders.get(sort or "", default)
    d = d.sort_values(column, ascending=ascending, na_position="last", kind="stable")

    total = len(d)
    page_size = max(1, min(page_size, 200))
    start = (max(page, 1) - 1) * page_size
    chunk = d.iloc[start:start + page_size]

    rows = []
    for _, r in chunk.iterrows():
        text = r[C_REVIEW]
        rows.append({
            "id": int(r[C_ID]),
            "review": mask_pii(text) if mask else text,
            "product": None if pd.isna(r[C_PRODUCT]) else str(r[C_PRODUCT]),
            "date": None if pd.isna(r[C_DATE]) else r[C_DATE].date().isoformat(),
            "sentiment": r[C_SENT],
            "confidence": round(float(r[C_CONF]), 1),
            "probabilities": {s: round(float(r[prob_col(s)]), 1) for s in SENTS},
            "aspects": list(r[C_ASPECTS]),
        })
    return {"total": total, "page": max(page, 1), "page_size": page_size, "rows": rows}


def export_csv(df: pd.DataFrame, raw_columns: list[str], mask: bool) -> str:
    out = df[[c for c in raw_columns if c in df.columns]].copy()
    if mask:
        for column in out.columns:
            if out[column].dtype == object or str(out[column].dtype).startswith("str"):
                out[column] = out[column].map(lambda v: mask_pii(v) if isinstance(v, str) else v)
    out["Predicted Sentiment"] = df[C_SENT].to_numpy()
    out["Confidence (%)"] = df[C_CONF].round(2).to_numpy()
    for s in SENTS:
        out[f"{s} Probability (%)"] = df[prob_col(s)].round(2).to_numpy()
    out["Detected Aspects"] = df[C_ASPECTS].map(lambda items: "; ".join(items)).to_numpy()
    buffer = io.StringIO()
    out.to_csv(buffer, index=False)
    return buffer.getvalue()


def filter_options(df: pd.DataFrame) -> dict:
    products = df[C_PRODUCT].value_counts()
    dates = df[C_DATE].dropna()
    return {
        "products": [{"name": str(p), "count": int(c)} for p, c in products.items()],
        "date_min": dates.min().date().isoformat() if len(dates) else None,
        "date_max": dates.max().date().isoformat() if len(dates) else None,
    }
