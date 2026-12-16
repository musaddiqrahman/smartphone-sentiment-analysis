import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend as RLegend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TrendingDown, TrendingUp } from "lucide-react";
import { api } from "../api/client";
import type { AspectRow, Emerging, Heatmap } from "../api/types";
import { SENTIMENTS } from "../api/types";
import { useAnalysis } from "../lib/AnalysisContext";
import { useFetch } from "../lib/useFetch";
import { cx, fmtInt, fmtNet, fmtPct } from "../lib/utils";
import { heatColor, theme } from "../theme";
import { Alert, Async, Badge, Card, ChartTip, EmptyState, PageHeader } from "../components/ui";

export function IssuesPage() {
  const { analysis, filters } = useAnalysis();
  const id = analysis?.id ?? "";
  const [focus, setFocus] = useState<"Negative" | "Positive" | "Neutral" | "All">("Negative");
  const [open, setOpen] = useState<string | null>(null);
  const on = !!analysis;
  const emerging = useFetch((s) => api.emerging(id, filters, s), [id, filters], on);
  const aspects = useFetch((s) => api.aspects(id, filters, s), [id, filters], on);
  const heatmap = useFetch((s) => api.heatmap(id, filters, s), [id, filters], on && !!analysis?.meta.has_product);
  const words = useFetch((s) => api.words(id, filters, focus, s), [id, filters, focus], on);

  if (!analysis) return <EmptyState title="No reviews yet" text="Upload a CSV to find what customers complain about." />;

  return (
    <>
      <PageHeader title="Complaints & issues" text="What customers talk about, which topics hurt sentiment most, and which problems are growing right now." />

      <Async state={emerging} minHeight={60}>{(e) => <EmergingSection data={e} />}</Async>

      <Async state={aspects}>
        {({ aspects: rows }) => rows.length === 0 ? (
          <Card title="Topics"><div>No topic keywords (battery, camera, display …) were found in these reviews.</div></Card>
        ) : (
          <div className="grid g21">
            <Card title="Sentiment by topic" sub="Each comment is judged separately, so a review can praise the camera and criticise the battery.">
              <div style={{ height: Math.max(280, rows.length * 38 + 60) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rows} layout="vertical" margin={{ left: 6, right: 16, top: 4 }}>
                    <CartesianGrid stroke={theme.grid} horizontal={false} />
                    <XAxis type="number" tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} allowDecimals={false} />
                    <YAxis type="category" dataKey="aspect" tick={{ fill: theme.text, fontSize: 12 }} width={96} stroke={theme.grid} />
                    <Tooltip content={<ChartTip valueFormatter={(v) => `${fmtInt(Number(v))} mentions`} />} cursor={{ fill: "rgba(255,255,255,.06)" }} />
                    <RLegend wrapperStyle={{ color: theme.text }} />
                    {SENTIMENTS.map((s) => (
                      <Bar key={s} dataKey={s.toLowerCase()} name={s} stackId="a" fill={theme.sentiment[s]} isAnimationActive={false} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="What to fix first" sub="Recoverable points: how much net sentiment would rise if every negative comment on that topic were fixed.">
              <div className="table-wrap" style={{ maxHeight: 420 }}>
                <table>
                  <thead><tr><th>Topic</th><th className="num">Negative</th><th className="num">Net</th><th className="num">Recoverable</th></tr></thead>
                  <tbody>
                    {[...rows].sort((a, b) => b.recoverable_points - a.recoverable_points).map((r) => (
                      <tr key={r.aspect} className="clickable" onClick={() => setOpen(open === r.aspect ? null : r.aspect)} tabIndex={0}
                        onKeyDown={(e) => { if (e.key === "Enter") setOpen(open === r.aspect ? null : r.aspect); }} aria-expanded={open === r.aspect}>
                        <td><b>{r.aspect}</b></td>
                        <td className="num">{fmtPct(r.negative_rate, 0)}</td>
                        <td className="num">{fmtNet(r.net)}</td>
                        <td className="num" style={{ color: theme.sentiment.Positive, fontWeight: 700 }}>+{r.recoverable_points.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="sub" style={{ marginTop: 8 }}>Click a topic to read real customer comments.</div>
            </Card>
          </div>
        )}
      </Async>

      {open && aspects.data && <Evidence row={aspects.data.aspects.find((a) => a.aspect === open)} onClose={() => setOpen(null)} />}

      {analysis.meta.has_product && (
        <Async state={heatmap} minHeight={60}>{(h) => <HeatmapCard data={h} />}</Async>
      )}

      <Card title="Most used words and phrases" sub="After removing filler words" right={
        <div className="chips">
          {(["Negative", "Neutral", "Positive", "All"] as const).map((f) => (
            <button key={f} className={cx("chip", f !== "All" && f, focus === f && "on")} aria-pressed={focus === f} onClick={() => setFocus(f)}>{f}</button>
          ))}
        </div>
      }>
        <Async state={words}>
          {(w) => (
            <div className="grid g2" style={{ marginBottom: 0 }}>
              {([["Single words", w.unigrams], ["Two-word phrases", w.bigrams]] as const).map(([title, list]) => (
                <div key={title}>
                  <h3>{title}</h3>
                  {list.length === 0 ? <div style={{ opacity: .85 }}>Not enough text.</div> : (
                    <div style={{ height: Math.max(220, list.length * 24 + 30) }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={[...list].reverse()} layout="vertical" margin={{ left: 6, right: 16 }}>
                          <CartesianGrid stroke={theme.grid} horizontal={false} />
                          <XAxis type="number" tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} allowDecimals={false} />
                          <YAxis type="category" dataKey="word" tick={{ fill: theme.text, fontSize: 12 }} width={150} stroke={theme.grid} interval={0} />
                          <Tooltip content={<ChartTip valueFormatter={(v) => `${fmtInt(Number(v))} reviews`} />} cursor={{ fill: "rgba(255,255,255,.06)" }} />
                          <Bar dataKey="count" name="Reviews" fill={focus === "All" ? theme.blue : theme.sentiment[focus]} radius={[0, 4, 4, 0]} isAnimationActive={false} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Async>
      </Card>
    </>
  );
}

function EmergingSection({ data }: { data: Emerging }) {
  if (!data.available) {
    return <Alert kind="info" title="Early-warning alerts need dates">{data.reason ?? "Add a date column to compare recent reviews with the period before."}</Alert>;
  }
  const rising = data.aspects.filter((a) => a.status !== "stable");
  const productRows = data.product_aspects.filter((a) => a.status !== "stable");
  return (
    <div style={{ marginBottom: 14 }}>
      {data.alerts.map((a, i) => <Alert key={i} kind={a.level === "warning" ? "warn" : "good"} title={a.title}>{a.text}</Alert>)}
      {data.alerts.length === 0 && <Alert kind="good" title="No unusual changes">Nothing is rising or falling faster than normal in the last {data.windows?.days} days.</Alert>}
      {(rising.length > 0 || productRows.length > 0) && (
        <Card title="Emerging issues" sub={data.windows ? `Last ${data.windows.days} days (${data.windows.recent.reviews} reviews) compared with the ${data.windows.previous.reviews} reviews before. Rates are negative mentions per 100 reviews.` : undefined}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Topic</th><th>Phone</th><th>Status</th><th className="num">Before</th><th className="num">Now</th><th className="num">Change</th></tr></thead>
              <tbody>
                {[...productRows.map((r) => ({ ...r, product: r.product })), ...rising.map((r) => ({ ...r, product: "All phones" }))].map((r) => (
                  <tr key={`${r.product}-${r.aspect}`}>
                    <td><b>{r.aspect}</b></td>
                    <td>{r.product}</td>
                    <td><Badge sentiment={r.status}>{r.status === "rising" ? <><TrendingUp size={12} style={{ verticalAlign: -1 }} /> Rising</> : <><TrendingDown size={12} style={{ verticalAlign: -1 }} /> Falling</>}</Badge></td>
                    <td className="num">{r.previous_rate.toFixed(1)}</td>
                    <td className="num">{r.recent_rate.toFixed(1)}</td>
                    <td className="num" style={{ fontWeight: 700, color: r.change_points > 0 ? theme.sentiment.Negative : theme.sentiment.Positive }}>{fmtNet(r.change_points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function Evidence({ row, onClose }: { row?: AspectRow; onClose: () => void }) {
  if (!row) return null;
  return (
    <Card title={`What customers say about ${row.aspect.toLowerCase()}`} sub="Real comments, picked where the model is most sure" right={<button className="btn small" onClick={onClose}>Close</button>}>
      <div className="grid g2" style={{ marginBottom: 0 }}>
        {(["negative", "positive"] as const).map((kind) => (
          <div key={kind}>
            <h3 style={{ color: kind === "negative" ? theme.sentiment.Negative : theme.sentiment.Positive }}>{kind === "negative" ? "Complaints" : "Praise"}</h3>
            {(row.quotes?.[kind] ?? []).length === 0 && <div style={{ opacity: .85 }}>No examples.</div>}
            {(row.quotes?.[kind] ?? []).map((q, i) => (
              <div className="quote" key={i} style={{ borderLeftColor: kind === "negative" ? theme.sentiment.Negative : theme.sentiment.Positive }}>
                “{q.text}”
                <small>{q.product ? `${q.product} · ` : ""}{Math.round(q.confidence)}% confidence</small>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Card>
  );
}

function HeatmapCard({ data }: { data: Heatmap }) {
  const [mode, setMode] = useState<"rate" | "count">("rate");
  if (data.products.length === 0 || data.aspects.length === 0) return null;
  const grid = mode === "rate" ? data.negative_rate : data.negative;
  const max = Math.max(1, ...grid.flat());
  return (
    <Card title="Where the problems are" sub="Each cell shows negative comments for one phone and topic. Darker red is worse." right={
      <div className="chips">
        <button className={cx("chip", mode === "rate" && "on")} onClick={() => setMode("rate")}>% of comments</button>
        <button className={cx("chip", mode === "count" && "on")} onClick={() => setMode("count")}>Count</button>
      </div>
    }>
      <div className="heat" style={{ gridTemplateColumns: `130px repeat(${data.aspects.length}, minmax(66px, 1fr))` }} role="table" aria-label="Negative comments by phone and topic">
        <div />
        {data.aspects.map((a) => <div className="hdr" key={a}>{a}</div>)}
        {data.products.map((p, i) => (
          <HeatRow key={p} name={p} cells={grid[i]} totals={data.totals[i]} max={max} mode={mode} />
        ))}
      </div>
    </Card>
  );
}

function HeatRow({ name, cells, totals, max, mode }: { name: string; cells: number[]; totals: number[]; max: number; mode: "rate" | "count" }) {
  return (
    <>
      <div className="rowhdr">{name}</div>
      {cells.map((v, i) => (
        <div className="cell" key={i} style={{ background: heatColor(v, max) }} title={`${v}${mode === "rate" ? "%" : ""} negative of ${totals[i]} comments`}>
          {totals[i] === 0 ? "–" : mode === "rate" ? `${Math.round(v)}%` : v}
        </div>
      ))}
    </>
  );
}
