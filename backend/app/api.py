"""HTTP routes."""
from __future__ import annotations

import io
import math
from datetime import date, datetime

import numpy as np
import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse

from . import analytics, config
from .analysis import Analysis, build_analysis, suggest_columns
from .constants import C_ASPECTS, C_CONF, C_DATE, C_PRODUCT, C_SENT
from .filters import Filters, apply_filters
from .model_service import service
from .schemas import AnalysisSummary, PredictRequest, PredictResponse
from .store import store
from .text import ASPECT_KEYWORDS, match_aspects, split_clauses

router = APIRouter(prefix="/api")


# --------------------------------------------------------------------- helpers
def to_py(value):
    """Make numpy / pandas values JSON safe (NaN becomes null)."""
    if isinstance(value, dict):
        return {str(k): to_py(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_py(v) for v in value]
    if value is pd.NaT or value is pd.NA:
        return None
    if isinstance(value, np.generic):
        value = value.item()
    if isinstance(value, float):
        return None if (math.isnan(value) or math.isinf(value)) else value
    if isinstance(value, (pd.Timestamp, datetime, date)):
        return value.isoformat()
    return value


def ok(data) -> JSONResponse:
    return JSONResponse(to_py(data))


def get_analysis(analysis_id: str) -> Analysis:
    found = store.get(analysis_id)
    if found is None:
        raise HTTPException(404, "Analysis not found. It may have expired; please upload the file again.")
    return found


def get_filters(
    product: list[str] = Query(default=[]),
    sentiment: list[str] = Query(default=[]),
    date_from: str | None = None,
    date_to: str | None = None,
) -> Filters:
    def parse(value):
        if not value:
            return None
        try:
            return pd.Timestamp(value).normalize()
        except (ValueError, TypeError):
            raise HTTPException(422, f"'{value}' is not a valid date (use YYYY-MM-DD).")

    bad = [s for s in sentiment if s not in ("Positive", "Neutral", "Negative")]
    if bad:
        raise HTTPException(422, f"Unknown sentiment: {bad[0]}")
    return Filters(products=product, sentiments=sentiment, date_from=parse(date_from), date_to=parse(date_to))


def read_upload(upload: UploadFile) -> pd.DataFrame:
    limit = config.MAX_UPLOAD_MB * 1024 * 1024
    raw = upload.file.read(limit + 1)
    if len(raw) > limit:
        raise HTTPException(413, f"File is larger than {config.MAX_UPLOAD_MB} MB.")
    if not raw.strip():
        raise HTTPException(422, "The file is empty.")

    last_error: Exception | None = None
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            frame = pd.read_csv(io.BytesIO(raw), encoding=encoding, low_memory=False)
            if frame.shape[1] == 1:  # maybe ; or tab separated
                frame = pd.read_csv(io.BytesIO(raw), encoding=encoding, sep=None, engine="python")
            break
        except UnicodeDecodeError as error:
            last_error = error
        except (pd.errors.ParserError, pd.errors.EmptyDataError, ValueError) as error:
            raise HTTPException(422, f"Could not read this CSV file: {error}")
    else:
        raise HTTPException(422, f"Could not decode this file: {last_error}")

    if frame.empty:
        raise HTTPException(422, "The file has no rows.")
    if len(frame) > config.MAX_ROWS:
        raise HTTPException(413, f"The file has {len(frame):,} rows; the limit is {config.MAX_ROWS:,}.")
    return frame


# ---------------------------------------------------------------- system routes
@router.get("/health", tags=["system"])
def health():
    return {"status": "ok", "model_loaded": service.model is not None, "model_is_demo": service.is_demo}


@router.get("/model", tags=["system"])
def model_info():
    """Algorithm, evaluation numbers and the words the model learned."""
    return ok(service.info())


@router.get("/aspects/config", tags=["system"])
def aspects_config():
    return ok({"aspects": ASPECT_KEYWORDS})


@router.get("/sample-csv", tags=["system"])
def sample_csv():
    path = config.PROJECT_ROOT / "frontend" / "public" / "sample_reviews.csv"
    if not path.exists():
        raise HTTPException(404, "Sample file not found. Run: python scripts/make_sample_data.py")
    return FileResponse(path, media_type="text/csv", filename="sample_reviews.csv")


# ------------------------------------------------------------ single review
@router.post("/predict", response_model=PredictResponse, tags=["predict"])
def predict(body: PredictRequest):
    """Classify one review, explain it and split it into aspect-level opinions."""
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Please enter a review.")

    labels, conf, probs = service.predict([text])
    label, confidence = labels[0], float(conf[0])

    clauses = []
    pieces = [c for c in split_clauses(text) if match_aspects(c)]
    if pieces:
        c_labels, c_conf, _ = service.predict(pieces)
        for piece, cl, cc in zip(pieces, c_labels, c_conf):
            clauses.append({"text": piece, "aspects": match_aspects(piece), "sentiment": cl, "confidence": round(float(cc), 1)})

    explanation = service.explain(text, label)
    return {
        "sentiment": label,
        "confidence": round(confidence, 1),
        "probabilities": {k: round(float(v[0]), 1) for k, v in probs.items()},
        "aspects": sorted({a for c in clauses for a in c["aspects"]}),
        "clauses": clauses,
        "explanation": explanation,
        "is_demo_model": service.is_demo,
        "note": None if explanation else "None of the words in this review are in the model's vocabulary, so the result is a weak guess.",
    }


# ------------------------------------------------------------- create analysis
@router.post("/analyses/preview", tags=["analysis"])
def preview(file: UploadFile = File(...)):
    """Read the file, show the first rows and guess the right columns."""
    frame = read_upload(file)
    sample = frame.head(5).astype(object).where(frame.head(5).notna(), None)
    return ok({
        "filename": file.filename,
        "row_count": len(frame),
        "columns": [str(c) for c in frame.columns],
        "rows": sample.to_dict(orient="records"),
        "suggested": suggest_columns(frame),
    })


@router.post("/analyses", response_model=AnalysisSummary, tags=["analysis"])
def create_analysis(
    file: UploadFile = File(...),
    review_column: str = Form(...),
    product_column: str | None = Form(None),
    date_column: str | None = Form(None),
):
    frame = read_upload(file)
    try:
        analysis = build_analysis(
            frame, name=file.filename or "reviews.csv", review_col=review_column,
            product_col=product_column or None, date_col=date_column or None, service=service,
        )
    except ValueError as error:
        raise HTTPException(422, str(error))
    store.put(analysis)
    return JSONResponse(to_py(_summary(analysis)))


def _summary(a: Analysis) -> dict:
    return {
        "id": a.id, "name": a.name, "created_at": a.created_at, "meta": a.meta,
        "filters": analytics.filter_options(a.df),
        "aspects": sorted(a.aspect_df["aspect"].unique().tolist()) if len(a.aspect_df) else [],
    }


@router.get("/analyses/{analysis_id}", response_model=AnalysisSummary, tags=["analysis"])
def analysis_summary(a: Analysis = Depends(get_analysis)):
    return JSONResponse(to_py(_summary(a)))


@router.delete("/analyses/{analysis_id}", tags=["analysis"])
def delete_analysis(analysis_id: str):
    if not store.delete(analysis_id):
        raise HTTPException(404, "Analysis not found.")
    return {"deleted": analysis_id}


# --------------------------------------------------------------- analytics
@router.get("/analyses/{analysis_id}/overview", tags=["analytics"])
def get_overview(a: Analysis = Depends(get_analysis), f: Filters = Depends(get_filters)):
    df, aspects = apply_filters(a, f)
    return ok(analytics.overview(df, aspects, a.meta["has_product"], a.meta["has_date"]))


@router.get("/analyses/{analysis_id}/trend", tags=["analytics"])
def get_trend(a: Analysis = Depends(get_analysis), f: Filters = Depends(get_filters)):
    df, _ = apply_filters(a, f)
    return ok(analytics.trend(df))


@router.get("/analyses/{analysis_id}/products", tags=["analytics"])
def get_products(min_reviews: int = Query(1, ge=1, le=1000), a: Analysis = Depends(get_analysis), f: Filters = Depends(get_filters)):
    df, aspects = apply_filters(a, f)
    return ok({"products": analytics.products_table(df, aspects, min_reviews)})


@router.get("/analyses/{analysis_id}/compare", tags=["analytics"])
def get_compare(
    products: list[str] = Query(..., min_length=1, max_length=6, alias="product_names"),
    min_mentions: int = Query(3, ge=1, le=100),
    a: Analysis = Depends(get_analysis), f: Filters = Depends(get_filters),
):
    """Aspect scores for the chosen products. The first two also get a head-to-head list."""
    _, aspects = apply_filters(a, f)
    return ok(analytics.compare_products(aspects, products, min_mentions))


@router.get("/analyses/{analysis_id}/aspects", tags=["analytics"])
def get_aspects(a: Analysis = Depends(get_analysis), f: Filters = Depends(get_filters)):
    df, aspects = apply_filters(a, f)
    return ok({"aspects": analytics.aspects_table(df, aspects, with_quotes=True)})


@router.get("/analyses/{analysis_id}/heatmap", tags=["analytics"])
def get_heatmap(top_products: int = Query(10, ge=2, le=25), a: Analysis = Depends(get_analysis), f: Filters = Depends(get_filters)):
    df, aspects = apply_filters(a, f)
    return ok(analytics.aspect_product_matrix(df, aspects, top_products))


@router.get("/analyses/{analysis_id}/words", tags=["analytics"])
def get_words(
    focus: str = Query("Negative", pattern="^(All|Positive|Neutral|Negative)$"),
    top: int = Query(20, ge=5, le=50),
    a: Analysis = Depends(get_analysis), f: Filters = Depends(get_filters),
):
    df, _ = apply_filters(a, f)
    if focus != "All":
        df = df[df[C_SENT] == focus]
    return ok(analytics.word_frequencies(df, top))


@router.get("/analyses/{analysis_id}/emerging", tags=["analytics"])
def get_emerging(window_days: int | None = Query(None, ge=3, le=90), a: Analysis = Depends(get_analysis), f: Filters = Depends(get_filters)):
    df, aspects = apply_filters(a, f)
    return ok(analytics.emerging(df, aspects, window_days))


@router.get("/analyses/{analysis_id}/reviews", tags=["analytics"])
def get_reviews(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    sort: str | None = Query(None, pattern="^(date_desc|date_asc|confidence_asc|confidence_desc)$"),
    q: str | None = Query(None, max_length=200),
    aspect: str | None = None,
    queue: bool = False,
    mask_pii: bool = True,
    a: Analysis = Depends(get_analysis), f: Filters = Depends(get_filters),
):
    """Paged review table. queue=true shows only low-confidence predictions for a human to check."""
    df, _ = apply_filters(a, f)
    return ok(analytics.review_page(df, page=page, page_size=page_size, sort=sort, q=q, aspect=aspect,
                                    queue=queue, mask=mask_pii, threshold=config.LOW_CONFIDENCE))


@router.get("/analyses/{analysis_id}/export", tags=["analytics"])
def export(mask_pii: bool = True, a: Analysis = Depends(get_analysis), f: Filters = Depends(get_filters)):
    df, _ = apply_filters(a, f)
    csv_text = analytics.export_csv(df, a.raw_columns, mask_pii)
    stem = (a.name.rsplit(".", 1)[0] or "reviews")[:60]
    return StreamingResponse(
        iter([csv_text.encode("utf-8-sig")]), media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{stem}_analysis.csv"'},
    )
