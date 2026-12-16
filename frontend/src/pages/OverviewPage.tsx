import { AlertTriangle, CircleCheck, Lightbulb, Smartphone, Sparkles, Wrench } from "lucide-react";
import { api } from "../api/client";
import type { Insight } from "../api/types";
import { useAnalysis } from "../lib/AnalysisContext";
import { useFetch } from "../lib/useFetch";
import { fmtInt, fmtNet, fmtPct } from "../lib/utils";
import { theme, netColor } from "../theme";
import { Async, Card, EmptyState, Kpi, PageHeader } from "../components/ui";
import { ConfidenceCurves, Donut, Gauge, SentimentShareTrend, TrendChart } from "../components/charts";

const ICONS: Record<Insight["kind"], React.ReactNode> = {
  mood: <Sparkles size={18} />, confidence: <CircleCheck size={18} />, issue: <Wrench size={18} />, product: <Smartphone size={18} />, alert: <AlertTriangle size={18} />,
};

export function OverviewPage() {
  const { analysis, filters } = useAnalysis();
  const id = analysis?.id ?? "";
  const overview = useFetch((s) => api.overview(id, filters, s), [id, filters], !!analysis);
  const trend = useFetch((s) => api.trend(id, filters, s), [id, filters], !!analysis);
  if (!analysis) return <EmptyState title="No reviews yet" text="Upload a CSV of customer reviews to see the executive dashboard." />;

  return (
    <>
      <PageHeader title="Executive dashboard" text="How customers feel overall, how sure the model is, and what changed over time." />
      <Async state={overview}>
        {(o) => o.total === 0 ? (
          <EmptyState title="No reviews match these filters" text="Widen the filters above or reset them." action={<span />} />
        ) : (
          <>
            <div className="grid g5">
              <Kpi label="Reviews" value={fmtInt(o.total)} hint={o.date_range ? `${o.date_range.min} to ${o.date_range.max}` : undefined} />
              <Kpi label="Positive" value={fmtPct(o.percent.Positive)} hint={`${fmtInt(o.counts.Positive)} reviews`} accent={theme.sentiment.Positive} />
              <Kpi label="Neutral" value={fmtPct(o.percent.Neutral)} hint={`${fmtInt(o.counts.Neutral)} reviews`} accent={theme.sentiment.Neutral} />
              <Kpi label="Negative" value={fmtPct(o.percent.Negative)} hint={`${fmtInt(o.counts.Negative)} reviews`} accent={theme.sentiment.Negative} />
              <Kpi label="Net sentiment" value={fmtNet(o.net)} hint="Positive % minus negative %" accent={netColor(o.net)} />
            </div>

            <div className="grid g3">
              <Card title="Sentiment mix"><Donut counts={o.counts} total={o.total} /></Card>
              <Card title="Net sentiment" sub="From -100 (all negative) to +100 (all positive)">
                <Gauge value={o.net} min={-100} max={100} color={netColor(o.net)} label="Net sentiment score" format={(v) => fmtNet(v)} />
              </Card>
              <Card title="Model confidence" sub={`${fmtInt(o.low_confidence_count)} reviews (${fmtPct(o.low_confidence_share, 0)}) are below ${o.low_confidence_threshold}% and need a human check`}>
                <Gauge value={o.avg_confidence} min={0} max={100} color={theme.blue} label="Average confidence" format={(v) => `${Math.round(v)}%`} />
              </Card>
            </div>

            <div className="grid g21">
              <Card title="Confidence curves" sub="How many reviews fall at each confidence level, per sentiment">
                <ConfidenceCurves data={o.confidence_curves} />
              </Card>
              <Card title="Insights" sub="Written automatically from the numbers">
                <div className="stack">
                  {o.insights.map((i, k) => (
                    <div className="insight" key={k}>
                      <div className="ico">{ICONS[i.kind] ?? <Lightbulb size={18} />}</div>
                      <div><b>{i.title}</b>{i.text}</div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </>
        )}
      </Async>

      <Async state={trend} minHeight={60}>
        {(t) => t.available && t.points.length > 1 ? (
          <div className="grid g2">
            <Card title="Net sentiment over time" sub={`${t.granularity ?? "Daily"} values, smoothed. Bars show review volume.`}>
              <TrendChart trend={t} />
            </Card>
            <Card title="Sentiment share over time" sub="Share of positive, neutral and negative reviews">
              <SentimentShareTrend trend={t} />
            </Card>
          </div>
        ) : (
          <Card title="Trend over time">
            <div style={{ opacity: .9 }}>{analysis.meta.has_date ? "Not enough dated reviews in this selection to draw a trend." : "Choose a date column when uploading to see trends and early-warning alerts."}</div>
          </Card>
        )}
      </Async>
    </>
  );
}
