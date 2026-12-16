"""Create the demo CSV used to try the dashboard:  python scripts/make_sample_data.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.demo_data import make_demo_reviews  # noqa: E402

target = Path(__file__).resolve().parents[2] / "frontend" / "public" / "sample_reviews.csv"
target.parent.mkdir(parents=True, exist_ok=True)
frame = make_demo_reviews()
frame.to_csv(target, index=False)
print(f"Wrote {len(frame)} sample reviews to {target}")
