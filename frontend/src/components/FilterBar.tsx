import { useEffect, useRef, useState } from "react";
import { ChevronDown, RotateCcw } from "lucide-react";
import { SENTIMENTS, type Sentiment } from "../api/types";
import { useAnalysis } from "../lib/AnalysisContext";
import { cx, fmtInt, hasActiveFilters, defaultFilters } from "../lib/utils";

function ProductPicker() {
  const { analysis, filters, setFilters } = useAnalysis();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  if (!analysis || !analysis.meta.has_product) return null;
  const options = analysis.filters.products;
  const toggle = (name: string) => {
    const next = filters.products.includes(name) ? filters.products.filter((p) => p !== name) : [...filters.products, name];
    setFilters({ ...filters, products: next });
  };
  const label = filters.products.length === 0 ? "All products" : filters.products.length === 1 ? filters.products[0] : `${filters.products.length} products`;
  return (
    <div className="grp prodpick" ref={ref}>
      <span>Product</span>
      <button className="btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="listbox">
        {label} <ChevronDown size={14} />
      </button>
      {open && (
        <div className="pop" role="listbox" aria-label="Products">
          {options.map((o) => (
            <label key={o.name}>
              <input type="checkbox" checked={filters.products.includes(o.name)} onChange={() => toggle(o.name)} />
              {o.name}
              <small>{fmtInt(o.count)}</small>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** Global filters: every analytics page reads them from the context. */
export function FilterBar() {
  const { analysis, filters, setFilters } = useAnalysis();
  if (!analysis) return null;
  const toggleSentiment = (s: Sentiment) => {
    const next = filters.sentiments.includes(s) ? filters.sentiments.filter((x) => x !== s) : [...filters.sentiments, s];
    setFilters({ ...filters, sentiments: next });
  };
  return (
    <div className="card filterbar" aria-label="Filters">
      <ProductPicker />
      <div className="grp">
        <span>Sentiment</span>
        <div className="chips">
          {SENTIMENTS.map((s) => (
            <button key={s} className={cx("chip", s, filters.sentiments.includes(s) && "on")} aria-pressed={filters.sentiments.includes(s)} onClick={() => toggleSentiment(s)}>
              {s}
            </button>
          ))}
        </div>
      </div>
      {analysis.meta.has_date && (
        <div className="grp">
          <span>Date range</span>
          <div className="dates">
            <input type="date" aria-label="From date" value={filters.dateFrom} min={analysis.filters.date_min ?? undefined} max={filters.dateTo || analysis.filters.date_max || undefined} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })} />
            <span>to</span>
            <input type="date" aria-label="To date" value={filters.dateTo} min={filters.dateFrom || analysis.filters.date_min || undefined} max={analysis.filters.date_max ?? undefined} onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })} />
          </div>
        </div>
      )}
      <div className="spacer" />
      <button className="btn" disabled={!hasActiveFilters(filters)} onClick={() => setFilters(defaultFilters)}>
        <RotateCcw size={14} /> Reset filters
      </button>
    </div>
  );
}
