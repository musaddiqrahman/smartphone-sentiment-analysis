import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Cpu, FileUp, FlaskConical, LayoutDashboard, MessageSquareText, Smartphone, Siren, Trash2 } from "lucide-react";
import { api } from "./api/client";
import type { Health } from "./api/types";
import { useAnalysis } from "./lib/AnalysisContext";
import { go, useRoute, type RouteId } from "./lib/useRoute";
import { cx, fmtInt } from "./lib/utils";
import { Alert, Spinner } from "./components/ui";
import { FilterBar } from "./components/FilterBar";
import { UploadPage } from "./pages/UploadPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ProductsPage } from "./pages/ProductsPage";
import { IssuesPage } from "./pages/IssuesPage";
import { ReviewsPage } from "./pages/ReviewsPage";
import { TryPage } from "./pages/TryPage";
import { ModelPage } from "./pages/ModelPage";

const NAV: { id: RouteId; label: string; icon: ReactNode; needsData: boolean }[] = [
  { id: "upload", label: "Upload reviews", icon: <FileUp size={18} />, needsData: false },
  { id: "overview", label: "Executive dashboard", icon: <LayoutDashboard size={18} />, needsData: true },
  { id: "products", label: "Phone comparison", icon: <Smartphone size={18} />, needsData: true },
  { id: "issues", label: "Complaints & issues", icon: <Siren size={18} />, needsData: true },
  { id: "reviews", label: "Review explorer", icon: <MessageSquareText size={18} />, needsData: true },
  { id: "try", label: "Try a review", icon: <FlaskConical size={18} />, needsData: false },
  { id: "model", label: "Model performance", icon: <Cpu size={18} />, needsData: false },
];

const FILTERED: RouteId[] = ["overview", "products", "issues", "reviews"];

export function App() {
  const route = useRoute();
  const { analysis, restoring, clearAnalysis } = useAnalysis();
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.health(controller.signal).then(setHealth).catch((e: unknown) => {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setHealthError(e instanceof Error ? e.message : "Cannot reach the server");
    });
    return () => controller.abort();
  }, []);

  useEffect(() => { document.title = "SmartInsight AI"; }, []);

  let page: ReactNode;
  switch (route) {
    case "upload": page = <UploadPage />; break;
    case "overview": page = <OverviewPage />; break;
    case "products": page = <ProductsPage />; break;
    case "issues": page = <IssuesPage />; break;
    case "reviews": page = <ReviewsPage />; break;
    case "try": page = <TryPage />; break;
    case "model": page = <ModelPage />; break;
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img src="/logo.png" alt="" />
          <div><b>SmartInsight AI</b><span>Review intelligence</span></div>
        </div>
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => (
            <button key={n.id} className={cx(route === n.id && "active")} aria-current={route === n.id ? "page" : undefined} onClick={() => go(n.id)} title={n.label}>
              {n.icon}<span className="txt">{n.label}</span>
              {n.needsData && analysis && <span className="dot" aria-hidden />}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <BarChart3 size={14} style={{ verticalAlign: -2 }} /> Sentiment, topics and alerts for smartphone reviews.
        </div>
      </aside>

      <main className="main">
        {healthError && <Alert kind="bad" title="Backend not reachable">{healthError}</Alert>}
        {health?.model_is_demo && (
          <div className="demo-banner">
            <Alert kind="warn" title="Demo model in use">
              Your trained model was not found in the <code>models</code> folder, so a small demo model is running. Sentiment results are for demonstration only. See the README to connect your real model.
            </Alert>
          </div>
        )}
        {analysis && (
          <div className="row" style={{ marginBottom: 12 }}>
            <span className="analysis-chip">
              <b>{analysis.name}</b> · {fmtInt(analysis.meta.rows_analyzed)} reviews
              {analysis.meta.has_product && <> · {fmtInt(analysis.filters.products.length)} phones</>}
            </span>
            <button className="btn small" onClick={() => { if (window.confirm("Remove this analysis from the server?")) clearAnalysis(); }}>
              <Trash2 size={14} /> Remove data
            </button>
          </div>
        )}
        {restoring ? (
          <div className="loading"><Spinner /> Reopening your last analysis…</div>
        ) : (
          <>
            {FILTERED.includes(route) && analysis && <FilterBar />}
            {page}
          </>
        )}
      </main>
    </div>
  );
}

