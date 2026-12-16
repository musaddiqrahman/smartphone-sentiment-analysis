from __future__ import annotations

from pydantic import BaseModel, Field


class PredictRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000, description="One customer review")


class WordImpact(BaseModel):
    word: str
    impact: float


class ClauseResult(BaseModel):
    text: str
    aspects: list[str]
    sentiment: str
    confidence: float


class PredictResponse(BaseModel):
    sentiment: str
    confidence: float
    probabilities: dict[str, float]
    aspects: list[str]
    clauses: list[ClauseResult]
    explanation: list[WordImpact]
    is_demo_model: bool
    note: str | None = None


class AnalysisSummary(BaseModel):
    id: str
    name: str
    created_at: str
    meta: dict
    filters: dict
    aspects: list[str]
