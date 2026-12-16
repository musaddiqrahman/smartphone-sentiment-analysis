import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { api } from "../api/client";
import type { PredictResult, ReviewQuery, ReviewRow } from "../api/types";
import { useAnalysis } from "../lib/AnalysisContext";
import { useFetch } from "../lib/useFetch";
import { fmtInt } from "../lib/utils";
import { Alert, Async, Badge, Card, EmptyState, Highlight, PageHeader, Spinner } from "../components/ui";
import { PredictionView } from "../components/PredictionView";

const PAGE_SIZE = 25;

export function ReviewsPage() {
  const { analysis, filters } = useAnalysis();
  const id = analysis?.id ?? "";
  const [text, setText] = useState("");
  const [query, setQuery] = useState<ReviewQuery>({ page: 1, pageSize: PAGE_SIZE, sort: "", q: "", aspect: "", queue: false, maskPii: true });
  const [openId, setOpenId] = useState<number | null>(null);

  // Wait a moment after typing before searching.
  useEffect(() => {
    const t = window.setTimeout(() => setQuery((q) => (q.q === text ? q : { ...q, q: text, page: 1 })), 300);
    return () => window.clearTimeout(t);
  }, [text]);

  // Back to page 1 whenever the global filters change.
  useEffect(() => { setQuery((q) => (q.page === 1 ? q : { ...q, page: 1 })); setOpenId(null); }, [filters]);

  const page = useFetch((s) => api.reviews(id, filters, query, s), [id, filters, query], !!analysis);
  if (!analysis) return <EmptyState title="No reviews yet" text="Upload a CSV to browse and check individual reviews." />;

  const set = (patch: Partial<ReviewQuery>) => { setQuery((q) => ({ ...q, ...patch, page: patch.page ?? 1 })); setOpenId(null); };
  const pages = page.data ? Math.max(1, Math.ceil(page.data.total / page.data.page_size)) : 1;

  return (
    <>
      <PageHeader title="Review explorer" text="Search every review, sort by how sure the model is, and open a row to see why it was scored that way." right={
        <a className="btn" href={api.exportUrl(id, filters, query.maskPii)}><Download size={16} /> Export CSV</a>
      } />
      <Card>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <label className="field" style={{ flex: "1 1 240px" }}>Search text
            <input type="search" placeholder="e.g. battery, overheating, refund" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <label className="field" style={{ width: 170 }}>Topic
            <select value={query.aspect} onChange={(e) => set({ aspect: e.target.value })}>
              <option value="">All topics</option>
              {analysis.aspects.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label className="field" style={{ width: 200 }}>Sort by
            <select value={query.sort} onChange={(e) => set({ sort: e.target.value })}>
              <option value="">Default</option>
              {analysis.meta.has_date && <option value="date_desc">Newest first</option>}
              {analysis.meta.has_date && <option value="date_asc">Oldest first</option>}
              <option value="confidence_asc">Least sure first</option>
              <option value="confidence_desc">Most sure first</option>
            </select>
          </label>
          <label className="toggle"><input type="checkbox" checked={query.queue} onChange={(e) => set({ queue: e.target.checked })} /> Needs human check only</label>
          <label className="toggle"><input type="checkbox" checked={query.maskPii} onChange={(e) => set({ maskPii: e.target.checked })} /> Hide emails and phone numbers</label>
        </div>
      </Card>
      <div style={{ height: 14 }} />

      {query.queue && <Alert kind="info" title="Human review queue">These are the reviews where the model is least sure. Checking them first gives the biggest accuracy gain.</Alert>}

      <Async state={page}>
        {(d) => d.rows.length === 0 ? (
          <Card><div>No reviews match.</div></Card>
        ) : (
          <Card title={`${fmtInt(d.total)} reviews`} sub={`Page ${d.page} of ${fmtInt(pages)}`}>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Review</th><th>Phone</th><th>Date</th><th>Sentiment</th><th className="num">Confidence</th><th>Topics</th></tr></thead>
                <tbody>
                  {d.rows.map((r) => (
                    <ReviewLine key={r.id} row={r} q={query.q} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <button className="btn small" disabled={d.page <= 1} onClick={() => set({ page: d.page - 1 })}><ChevronLeft size={14} /> Previous</button>
              <span className="mono">{d.page} / {fmtInt(pages)}</span>
              <button className="btn small" disabled={d.page >= pages} onClick={() => set({ page: d.page + 1 })}>Next <ChevronRight size={14} /></button>
            </div>
          </Card>
        )}
      </Async>
    </>
  );
}

function ReviewLine({ row, q, open, onToggle }: { row: ReviewRow; q: string; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className="clickable" onClick={onToggle} tabIndex={0} aria-expanded={open} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } }}>
        <td style={{ maxWidth: 520 }}><Highlight text={row.review} query={q} /></td>
        <td>{row.product ?? "–"}</td>
        <td className="mono" style={{ whiteSpace: "nowrap" }}>{row.date ?? "–"}</td>
        <td><Badge sentiment={row.sentiment}>{row.sentiment}</Badge></td>
        <td className="num">{Math.round(row.confidence)}%</td>
        <td>{row.aspects.join(", ") || "–"}</td>
      </tr>
      {open && (
        <tr><td colSpan={6} className="expand"><Explain text={row.review} /></td></tr>
      )}
    </>
  );
}

function Explain({ text }: { text: string }) {
  const result = useFetch<PredictResult>((s) => api.predict(text, s), [text]);
  if (result.error && !result.data) return <Alert kind="bad">{result.error}</Alert>;
  if (!result.data) return <div className="loading"><Spinner /> Explaining…</div>;
  return <PredictionView result={result.data} />;
}
