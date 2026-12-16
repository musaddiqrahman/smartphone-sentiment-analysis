import { useState } from "react";
import { Wand2 } from "lucide-react";
import { api } from "../api/client";
import type { PredictResult } from "../api/types";
import { Alert, Card, PageHeader, Spinner } from "../components/ui";
import { PredictionView } from "../components/PredictionView";

const EXAMPLES = [
  "Battery lasts two full days and the camera is stunning, but the phone gets hot when gaming.",
  "Screen is gorgeous, however the software is full of bloatware and updates are slow.",
  "Terrible battery life, it dies by lunch. Not worth the price at all.",
  "It is an okay phone. Does what I need, nothing special.",
];

export function TryPage() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<PredictResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(value: string) {
    const clean = value.trim();
    if (!clean) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await api.predict(clean));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Prediction failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Try a review" text="Type or paste one customer review. You will see the prediction, how sure the model is, and which words and topics drove it." />
      <Card>
        <label className="field">Customer review
          <textarea value={text} maxLength={5000} onChange={(e) => setText(e.target.value)} placeholder="Paste a review here…" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") void run(text); }} />
        </label>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn primary" disabled={busy || !text.trim()} onClick={() => void run(text)}>
            {busy ? <><Spinner /> Analysing…</> : <><Wand2 size={16} /> Analyse review</>}
          </button>
          <span style={{ opacity: .85 }}>Try an example:</span>
          {EXAMPLES.map((ex, i) => (
            <button key={i} className="chip" onClick={() => { setText(ex); void run(ex); }}>Example {i + 1}</button>
          ))}
        </div>
      </Card>
      <div style={{ height: 14 }} />
      {error && <Alert kind="bad" title="Could not analyse">{error}</Alert>}
      {result && <PredictionView result={result} />}
    </>
  );
}
