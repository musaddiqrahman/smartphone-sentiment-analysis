import io
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.demo_data import make_demo_reviews  # noqa: E402
from app.main import app  # noqa: E402
from app.text import match_aspects, mask_pii, split_clauses  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def csv_bytes():
    return make_demo_reviews(600, seed=11).to_csv(index=False).encode()


@pytest.fixture(scope="module")
def analysis_id(client, csv_bytes):
    response = client.post(
        "/api/analyses",
        files={"file": ("reviews.csv", csv_bytes, "text/csv")},
        data={"review_column": "review_text", "product_column": "product", "date_column": "date"},
    )
    assert response.status_code == 200, response.text
    return response.json()["id"]


# ------------------------------------------------------------------- text
def test_split_clauses_separates_opinions():
    parts = split_clauses("The camera is great, the battery drains fast but the price is fair.")
    assert len(parts) == 3
    assert match_aspects(parts[1]) == ["Battery"]


def test_shared_verdict_not_split():
    assert len(split_clauses("The camera, battery and screen are great")) == 1


def test_mask_pii():
    masked = mask_pii("mail me at a.b@c.com or +1 555 123 4567 see https://x.io/a")
    assert "@" not in masked and "555" not in masked and "x.io" not in masked


# ------------------------------------------------------------------ system
def test_health_and_model(client):
    assert client.get("/api/health").json()["model_loaded"] is True
    info = client.get("/api/model").json()
    assert set(info["classes"]) == {"Positive", "Neutral", "Negative"}
    assert info["metrics"]["accuracy"] > 0
    assert info["top_terms"]["Positive"]


def test_predict(client):
    r = client.post("/api/predict", json={"text": "The battery drains very quickly but the camera takes stunning photos."})
    assert r.status_code == 200
    body = r.json()
    assert body["sentiment"] in {"Positive", "Neutral", "Negative"}
    assert abs(sum(body["probabilities"].values()) - 100) < 1
    sentiments = {c["aspects"][0]: c["sentiment"] for c in body["clauses"]}
    assert sentiments["Battery"] == "Negative" and sentiments["Camera"] == "Positive"
    assert body["explanation"]


def test_predict_validation(client):
    assert client.post("/api/predict", json={"text": ""}).status_code == 422
    assert client.post("/api/predict", json={"text": "   "}).status_code == 422
    assert client.post("/api/predict", json={}).status_code == 422


# ----------------------------------------------------------------- upload
def test_preview_guesses_columns(client, csv_bytes):
    r = client.post("/api/analyses/preview", files={"file": ("r.csv", csv_bytes, "text/csv")})
    assert r.status_code == 200
    body = r.json()
    assert body["suggested"] == {"review": "review_text", "product": "product", "date": "date"}
    assert len(body["rows"]) == 5 and body["row_count"] == 600


def test_upload_rejects_bad_input(client, csv_bytes):
    assert client.post("/api/analyses/preview", files={"file": ("e.csv", b"", "text/csv")}).status_code == 422
    r = client.post("/api/analyses", files={"file": ("r.csv", csv_bytes, "text/csv")}, data={"review_column": "nope"})
    assert r.status_code == 422 and "nope" in r.json()["detail"]


def test_missing_analysis_is_404(client):
    assert client.get("/api/analyses/doesnotexist/overview").status_code == 404
    assert client.get("/api/analyses/../etc/overview").status_code in (404, 422)


# --------------------------------------------------------------- analytics
def test_overview_numbers_add_up(client, analysis_id):
    o = client.get(f"/api/analyses/{analysis_id}/overview").json()
    assert o["total"] == 600 and sum(o["counts"].values()) == 600
    assert abs(sum(o["percent"].values()) - 100) < 0.5
    assert -100 <= o["net"] <= 100
    assert o["confidence_curves"] and o["insights"]


def test_filters_change_results(client, analysis_id):
    base = client.get(f"/api/analyses/{analysis_id}/overview").json()["total"]
    one = client.get(f"/api/analyses/{analysis_id}/overview", params={"product": "Nova X2"}).json()["total"]
    neg = client.get(f"/api/analyses/{analysis_id}/overview", params={"sentiment": "Negative"}).json()
    assert 0 < one < base
    assert neg["counts"]["Positive"] == 0 and neg["total"] > 0
    dated = client.get(f"/api/analyses/{analysis_id}/overview", params={"date_from": "2026-11-01"}).json()["total"]
    assert 0 < dated < base
    assert client.get(f"/api/analyses/{analysis_id}/overview", params={"sentiment": "Bogus"}).status_code == 422
    assert client.get(f"/api/analyses/{analysis_id}/overview", params={"date_from": "not-a-date"}).status_code == 422


def test_empty_filter_result_is_safe(client, analysis_id):
    params = {"product": "Nova X2", "date_from": "2030-01-01"}
    for path in ("overview", "trend", "products", "aspects", "heatmap", "words", "emerging", "reviews"):
        r = client.get(f"/api/analyses/{analysis_id}/{path}", params=params)
        assert r.status_code == 200, (path, r.text)


def test_trend_and_emerging(client, analysis_id):
    t = client.get(f"/api/analyses/{analysis_id}/trend").json()
    assert t["available"] and t["points"]
    em = client.get(f"/api/analyses/{analysis_id}/emerging").json()
    assert em["available"]
    battery_alert = [r for r in em["product_aspects"] if r["product"] == "Nova X2" and r["aspect"] == "Battery"]
    assert battery_alert, "the planted Nova X2 battery issue should be detected"


def test_products_compare_aspects(client, analysis_id):
    products = client.get(f"/api/analyses/{analysis_id}/products", params={"min_reviews": 5}).json()["products"]
    assert len(products) >= 5 and products == sorted(products, key=lambda p: -p["net"])
    cmp = client.get(f"/api/analyses/{analysis_id}/compare", params={"product_names": ["Nova X2", "Pixelon 9"]}).json()
    assert len(cmp["series"]) == 2 and cmp["aspects"] and cmp["edges"]
    aspects = client.get(f"/api/analyses/{analysis_id}/aspects").json()["aspects"]
    assert aspects and aspects[0]["quotes"]["negative"]
    heat = client.get(f"/api/analyses/{analysis_id}/heatmap").json()
    assert len(heat["negative"]) == len(heat["products"]) and len(heat["negative"][0]) == len(heat["aspects"])
    words = client.get(f"/api/analyses/{analysis_id}/words", params={"focus": "Negative"}).json()
    assert words["unigrams"] and words["bigrams"]


def test_review_explorer(client, analysis_id):
    page = client.get(f"/api/analyses/{analysis_id}/reviews", params={"page_size": 10}).json()
    assert page["total"] == 600 and len(page["rows"]) == 10
    queue = client.get(f"/api/analyses/{analysis_id}/reviews", params={"queue": True}).json()
    assert queue["total"] > 0 and all(r["confidence"] < 60 for r in queue["rows"])
    confidences = [r["confidence"] for r in queue["rows"]]
    assert confidences == sorted(confidences)
    found = client.get(f"/api/analyses/{analysis_id}/reviews", params={"q": "battery drains"}).json()
    assert found["total"] > 0 and all("battery drains" in r["review"].lower() for r in found["rows"])
    assert client.get(f"/api/analyses/{analysis_id}/reviews", params={"sort": "bogus"}).status_code == 422


def test_pii_is_masked_by_default(client, analysis_id):
    default = client.get(f"/api/analyses/{analysis_id}/reviews", params={"q": "Email me", "page_size": 50}).json()
    assert default["total"] > 0 and all("@" not in r["review"] for r in default["rows"])
    raw = client.get(f"/api/analyses/{analysis_id}/reviews", params={"q": "Email me", "mask_pii": False}).json()
    assert any("@" in r["review"] for r in raw["rows"])


def test_export_csv(client, analysis_id):
    r = client.get(f"/api/analyses/{analysis_id}/export", params={"product": "Aero Go"})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    import pandas as pd
    frame = pd.read_csv(io.BytesIO(r.content))
    assert set(frame["product"]) == {"Aero Go"}
    assert {"Predicted Sentiment", "Confidence (%)", "Detected Aspects"} <= set(frame.columns)
    assert "@" not in " ".join(frame["review_text"].astype(str))


def test_delete(client, csv_bytes):
    created = client.post("/api/analyses", files={"file": ("r.csv", csv_bytes, "text/csv")},
                          data={"review_column": "review_text"}).json()
    assert created["meta"]["has_product"] is False and created["meta"]["has_date"] is False
    assert client.delete(f"/api/analyses/{created['id']}").status_code == 200
    assert client.get(f"/api/analyses/{created['id']}/overview").status_code == 404


def test_works_without_product_or_date(client, csv_bytes):
    created = client.post("/api/analyses", files={"file": ("r.csv", csv_bytes, "text/csv")},
                          data={"review_column": "review_text"}).json()
    aid = created["id"]
    assert client.get(f"/api/analyses/{aid}/overview").status_code == 200
    assert client.get(f"/api/analyses/{aid}/trend").json()["available"] is False
    assert client.get(f"/api/analyses/{aid}/emerging").json()["available"] is False
    assert client.get(f"/api/analyses/{aid}/products").json()["products"] == []
