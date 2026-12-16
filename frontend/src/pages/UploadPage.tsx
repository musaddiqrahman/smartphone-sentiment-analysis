import { useRef, useState } from "react";
import { FileSpreadsheet, Sparkles, UploadCloud } from "lucide-react";
import { api } from "../api/client";
import type { Preview } from "../api/types";
import { useAnalysis } from "../lib/AnalysisContext";
import { go } from "../lib/useRoute";
import { cx, fmtInt, truncate } from "../lib/utils";
import { Alert, Card, PageHeader, Spinner } from "../components/ui";

export function UploadPage() {
  const { analysis, setAnalysis } = useAnalysis();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [cols, setCols] = useState({ review: "", product: "", date: "" });
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<"preview" | "analyze" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(next: File) {
    setError(null);
    setFile(next);
    setPreview(null);
    setBusy("preview");
    try {
      const p = await api.preview(next);
      setPreview(p);
      setCols({ review: p.suggested.review ?? "", product: p.suggested.product ?? "", date: p.suggested.date ?? "" });
    } catch (e) {
      setFile(null);
      setError(e instanceof Error ? e.message : "Could not read the file");
    } finally {
      setBusy(null);
    }
  }

  async function useSample() {
    setError(null);
    try {
      const response = await fetch("/sample_reviews.csv");
      if (!response.ok) throw new Error("Sample file not found");
      const blob = await response.blob();
      await choose(new File([blob], "sample_reviews.csv", { type: "text/csv" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the sample");
    }
  }

  async function analyze() {
    if (!file || !cols.review) return;
    setBusy("analyze");
    setError(null);
    try {
      const summary = await api.createAnalysis(file, cols);
      setAnalysis(summary);
      go("overview");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setBusy(null);
    }
  }

  const options = preview?.columns ?? [];
  return (
    <>
      <PageHeader title="Upload reviews" text="Upload a CSV with one customer review per row. A product column adds phone comparison, and a date column adds trends and early-warning alerts." />
      {analysis && (
        <Alert kind="good" title="An analysis is already open">
          “{analysis.name}” with {fmtInt(analysis.meta.rows_analyzed)} reviews. <button className="btn small" onClick={() => go("overview")}>Open dashboard</button> Uploading another file replaces it.
        </Alert>
      )}
      {error && <Alert kind="bad" title="Something went wrong">{error}</Alert>}

      <Card>
        <div
          className={cx("dropzone", over && "over")}
          role="button" tabIndex={0}
          aria-label="Choose a CSV file"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void choose(f); }}
        >
          <UploadCloud size={44} />
          <b>{file ? file.name : "Drop a CSV file here, or click to choose"}</b>
          <p>Up to 50 MB. Reviews are analysed on the server and not shared with anyone.</p>
        </div>
        <input ref={inputRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void choose(f); e.target.value = ""; }} />
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={() => void useSample()} disabled={busy !== null}><Sparkles size={16} /> Use sample data</button>
          <span style={{ opacity: .85 }}>900 made-up reviews for 8 fictional phones, with a planted battery problem so you can see the alerts.</span>
        </div>
        {busy === "preview" && <div className="loading"><Spinner /> Reading file…</div>}
      </Card>

      {preview && (
        <div className="grid g12" style={{ marginTop: 14 }}>
          <Card title="Which columns?" sub={`${fmtInt(preview.row_count)} ${preview.row_count === 1 ? "row" : "rows"} found. We guessed the columns, change them if needed.`}>
            <div className="stack">
              <label className="field">Review text (required)
                <select value={cols.review} onChange={(e) => setCols({ ...cols, review: e.target.value })}>
                  <option value="">Choose a column…</option>
                  {options.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="field">Product / phone model (optional)
                <select value={cols.product} onChange={(e) => setCols({ ...cols, product: e.target.value })}>
                  <option value="">None</option>
                  {options.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="field">Date (optional)
                <select value={cols.date} onChange={(e) => setCols({ ...cols, date: e.target.value })}>
                  <option value="">None</option>
                  {options.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <button className="btn primary" disabled={!cols.review || busy !== null} onClick={() => void analyze()}>
                {busy === "analyze" ? <><Spinner /> Analysing…</> : <><FileSpreadsheet size={16} /> Analyse all reviews</>}
              </button>
            </div>
          </Card>
          <Card title="Preview" sub="First rows of your file">
            <div className="table-wrap" style={{ maxHeight: 360 }}>
              <table>
                <thead><tr>{preview.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>
                  {preview.rows.map((r, i) => (
                    <tr key={i}>{preview.columns.map((c) => <td key={c}>{truncate(String(r[c] ?? ""), 90)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
