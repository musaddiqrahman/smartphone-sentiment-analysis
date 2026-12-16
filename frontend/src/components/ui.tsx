import type { CSSProperties, ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, Inbox } from "lucide-react";
import type { FetchState } from "../lib/useFetch";
import { go } from "../lib/useRoute";
import { theme } from "../theme";
import { cx } from "../lib/utils";
import type { Sentiment } from "../api/types";

export function Card({ title, sub, right, children, className, style }: {
  title?: string; sub?: string; right?: ReactNode; children: ReactNode; className?: string; style?: CSSProperties;
}) {
  return (
    <section className={cx("card", className)} style={style}>
      {(title || right) && (
        <div className="card-head">
          <div>
            {title && <h3>{title}</h3>}
            {sub && <div className="sub">{sub}</div>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint, accent }: { label: string; value: ReactNode; hint?: string; accent?: string }) {
  return (
    <div className="card kpi" style={{ "--accent": accent ?? theme.blue } as CSSProperties}>
      <div className="label">{label}</div>
      <div className="value mono">{value}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function Badge({ sentiment, children }: { sentiment?: Sentiment | "plain" | "rising" | "falling" | "stable"; children: ReactNode }) {
  return <span className={cx("badge", sentiment)}>{children}</span>;
}

export function Spinner() {
  return <span className="spinner" role="status" aria-label="Loading" />;
}

export function Alert({ kind = "info", title, children }: { kind?: "info" | "warn" | "bad" | "good"; title?: string; children?: ReactNode }) {
  const Icon = kind === "bad" || kind === "warn" ? AlertTriangle : kind === "good" ? CheckCircle2 : Info;
  return (
    <div className={cx("alert", kind === "info" ? "" : kind)} role={kind === "bad" ? "alert" : "status"}>
      <Icon size={18} />
      <div>
        {title && <b>{title}</b>}
        {title && children ? <div>{children}</div> : children}
      </div>
    </div>
  );
}

/** Shows a spinner / error / the content for a useFetch result. */
export function Async<T>({ state, children, minHeight = 120 }: { state: FetchState<T>; children: (data: T) => ReactNode; minHeight?: number }) {
  if (state.error && !state.data) {
    return (
      <div className="alert bad" role="alert" style={{ minHeight }}>
        <AlertTriangle size={18} />
        <div>
          <b>Could not load this section</b>
          <div>{state.error}</div>
          <button className="btn small" style={{ marginTop: 8 }} onClick={state.reload}>Try again</button>
        </div>
      </div>
    );
  }
  if (!state.data) {
    return <div className="loading" style={{ minHeight }}><Spinner /> Loading…</div>;
  }
  return (
    <div style={{ opacity: state.loading ? 0.6 : 1, transition: "opacity .15s" }} aria-busy={state.loading}>
      {state.error && <Alert kind="warn">Showing the previous result. {state.error}</Alert>}
      {children(state.data)}
    </div>
  );
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="card empty">
      <Inbox size={44} />
      <h2>{title}</h2>
      <p>{text}</p>
      {action ?? <button className="btn primary" onClick={() => go("upload")}>Upload reviews</button>}
    </div>
  );
}

interface TipEntry { name?: string | number; value?: unknown; color?: string }

/** Tooltip used by all Recharts charts so the text stays white on a dark card. */
export function ChartTip({ active, payload, label, valueFormatter, labelFormatter }: {
  active?: boolean; payload?: TipEntry[]; label?: unknown;
  valueFormatter?: (value: unknown, name: string) => string;
  labelFormatter?: (label: unknown) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="chart-tip">
      {label !== undefined && label !== "" && <b>{labelFormatter ? labelFormatter(label) : String(label)}</b>}
      {payload.map((p, i) => (
        <div className="line" key={i}>
          <span><i style={{ background: p.color }} />{String(p.name ?? "")}</span>
          <span className="mono">{valueFormatter ? valueFormatter(p.value, String(p.name ?? "")) : String(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="legend-row">
      {items.map((i) => <span key={i.label}><i style={{ background: i.color }} />{i.label}</span>)}
    </div>
  );
}

export function PageHeader({ title, text, right }: { title: string; text?: string; right?: ReactNode }) {
  return (
    <div className="topbar">
      <div>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {right}
    </div>
  );
}

/** Wraps a search hit with a highlight. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  let idx = lower.indexOf(needle, from);
  let key = 0;
  while (idx !== -1) {
    if (idx > from) parts.push(text.slice(from, idx));
    parts.push(<mark className="hl" key={key++}>{text.slice(idx, idx + needle.length)}</mark>);
    from = idx + needle.length;
    idx = lower.indexOf(needle, from);
  }
  parts.push(text.slice(from));
  return <>{parts}</>;
}
