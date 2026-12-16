import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SENTIMENTS, type PredictResult } from "../api/types";
import { theme } from "../theme";
import { Badge, ChartTip, Legend } from "./ui";
import { Gauge } from "./charts";
import { fmtPct } from "../lib/utils";

/** Shared by the "Try a review" page and the row details in the review explorer. */
export function PredictionView({ result }: { result: PredictResult }) {
  const probs = SENTIMENTS.map((s) => ({ name: s, value: result.probabilities[s] }));
  const words = [...result.explanation].sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact)).slice(0, 10).reverse();
  return (
    <div className="stack">
      {result.note && <div className="alert warn" role="status">{result.note}</div>}
      <div className="grid g3" style={{ marginBottom: 0 }}>
        <div className="card">
          <h3>Prediction</h3>
          <div style={{ margin: "8px 0" }}><Badge sentiment={result.sentiment}>{result.sentiment}</Badge></div>
          <Gauge value={result.confidence} min={0} max={100} color={theme.sentiment[result.sentiment]} label="Model confidence" format={(v) => `${Math.round(v)}%`} />
        </div>
        <div className="card">
          <h3>Class probabilities</h3>
          <div style={{ height: 190 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={probs} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid stroke={theme.grid} horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fill: theme.text, fontSize: 12 }} tickFormatter={(v) => `${v}%`} stroke={theme.grid} />
                <YAxis type="category" dataKey="name" tick={{ fill: theme.text, fontSize: 12 }} width={64} stroke={theme.grid} />
                <Tooltip content={<ChartTip valueFormatter={(v) => fmtPct(Number(v))} />} cursor={{ fill: "rgba(255,255,255,.06)" }} />
                <Bar dataKey="value" name="Probability" radius={[0, 6, 6, 0]} isAnimationActive={false}>
                  {probs.map((p) => <Cell key={p.name} fill={theme.sentiment[p.name]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <h3>Topics mentioned</h3>
          <div className="chips" style={{ marginTop: 8 }}>
            {result.aspects.length === 0 && <span style={{ opacity: .85 }}>No known topic keywords found.</span>}
            {result.aspects.map((a) => <span key={a} className="badge plain">{a}</span>)}
          </div>
          <h3 style={{ marginTop: 16 }}>By clause</h3>
          <div className="sub">Each part of the review is scored on its own.</div>
          {result.clauses.map((c, i) => (
            <div className="quote" key={i} style={{ borderLeftColor: theme.sentiment[c.sentiment] }}>
              {c.text}
              <small>
                <Badge sentiment={c.sentiment}>{c.sentiment}</Badge> {Math.round(c.confidence)}%{c.aspects.length > 0 && ` · ${c.aspects.join(", ")}`}
              </small>
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h3>Which words pushed the prediction</h3>
        <div className="sub">Bars to the right pushed the model toward “{result.sentiment}”. Bars to the left pushed it away.</div>
        <Legend items={[{ label: `Toward ${result.sentiment}`, color: theme.sentiment[result.sentiment] }, { label: "Away from it", color: theme.blue }]} />
        {words.length === 0 ? (
          <div style={{ opacity: .85 }}>None of the words in this review are in the model’s vocabulary.</div>
        ) : (
          <div style={{ height: Math.max(160, words.length * 30 + 40) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={words} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid stroke={theme.grid} horizontal={false} />
                <XAxis type="number" tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} />
                <YAxis type="category" dataKey="word" tick={{ fill: theme.text, fontSize: 12 }} width={96} stroke={theme.grid} />
                <Tooltip content={<ChartTip valueFormatter={(v) => Number(v).toFixed(3)} />} cursor={{ fill: "rgba(255,255,255,.06)" }} />
                <Bar dataKey="impact" name="Influence" radius={4} isAnimationActive={false}>
                  {words.map((w) => <Cell key={w.word} fill={w.impact >= 0 ? theme.sentiment[result.sentiment] : theme.blue} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
