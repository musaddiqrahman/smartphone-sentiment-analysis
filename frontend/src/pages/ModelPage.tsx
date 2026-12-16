import { Bar, BarChart, CartesianGrid, Cell, Legend as RLegend, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api/client";
import { SENTIMENTS } from "../api/types";
import { useFetch } from "../lib/useFetch";
import { fmtInt, fmtPct } from "../lib/utils";
import { theme } from "../theme";
import { Alert, Async, Card, ChartTip, Kpi, PageHeader } from "../components/ui";

export function ModelPage() {
  const model = useFetch((s) => api.model(s), []);
  return (
    <>
      <PageHeader title="Model performance" text="How the sentiment model was built, how well it did on held-out reviews, and which words it learned." />
      <Async state={model}>
        {(m) => {
          const report = m.metrics.report;
          const perClass = report.map((r) => ({ name: r.sentiment, Precision: r.precision * 100, Recall: r.recall * 100, "F1-score": r.f1 * 100 }));
          const radar = [
            { metric: "Precision", ...Object.fromEntries(report.map((r) => [r.sentiment, r.precision * 100])) },
            { metric: "Recall", ...Object.fromEntries(report.map((r) => [r.sentiment, r.recall * 100])) },
            { metric: "F1-score", ...Object.fromEntries(report.map((r) => [r.sentiment, r.f1 * 100])) },
          ];
          const support = report.map((r) => ({ name: r.sentiment, value: r.support }));
          return (
            <>
              {m.is_demo && <Alert kind="warn" title="These are not your model's numbers">The demo model is running, so the figures below belong to the demo setup only.</Alert>}
              <div className="grid g4">
                <Kpi label="Accuracy" value={fmtPct(m.metrics.accuracy, 2)} hint="Correct predictions on test reviews" accent={theme.sentiment.Positive} />
                <Kpi label="Macro F1-score" value={m.metrics.macro_f1.toFixed(4)} hint="Average of the three classes, equal weight" accent={theme.purple} />
                <Kpi label="Test reviews" value={fmtInt(m.metrics.test_reviews)} />
                <Kpi label="Vocabulary" value={fmtInt(m.vocabulary_size)} hint={`${m.vectorizer} → ${m.algorithm}`} />
              </div>

              <div className="grid g3">
                <Card title="Precision, recall and F1 per class">
                  <div style={{ height: 280 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={perClass} margin={{ top: 8, right: 8, left: 0 }}>
                        <CartesianGrid stroke={theme.grid} vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} />
                        <YAxis domain={[0, 100]} tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} width={36} />
                        <Tooltip content={<ChartTip valueFormatter={(v) => fmtPct(Number(v))} />} cursor={{ fill: "rgba(255,255,255,.06)" }} />
                        <RLegend wrapperStyle={{ color: theme.text }} />
                        <Bar dataKey="Precision" fill={theme.blue} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                        <Bar dataKey="Recall" fill={theme.purple} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                        <Bar dataKey="F1-score" fill={theme.pink} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
                <Card title="Class radar">
                  <div style={{ height: 280 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <RadarChart data={radar} outerRadius="80%">
                        <PolarGrid stroke={theme.grid} />
                        <PolarAngleAxis dataKey="metric" tick={{ fill: theme.text, fontSize: 12 }} />
                        <PolarRadiusAxis domain={[0, 100]} tick={{ fill: theme.text, fontSize: 10 }} stroke={theme.grid} />
                        <Tooltip content={<ChartTip valueFormatter={(v) => fmtPct(Number(v))} />} />
                        <RLegend wrapperStyle={{ color: theme.text }} />
                        {SENTIMENTS.map((s) => <Radar key={s} name={s} dataKey={s} stroke={theme.sentiment[s]} fill={theme.sentiment[s]} fillOpacity={0.2} isAnimationActive={false} />)}
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
                <Card title="Class balance" sub="Test reviews per class. Fewer neutral reviews makes that class harder to learn.">
                  <div style={{ height: 280 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={support} margin={{ top: 8, right: 8, left: 0 }}>
                        <CartesianGrid stroke={theme.grid} vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} />
                        <YAxis tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} width={44} />
                        <Tooltip content={<ChartTip valueFormatter={(v) => `${fmtInt(Number(v))} reviews`} />} cursor={{ fill: "rgba(255,255,255,.06)" }} />
                        <Bar dataKey="value" name="Reviews" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                          {support.map((s) => <Cell key={s.name} fill={theme.sentiment[s.name]} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              </div>

              <Card title="Classification report">
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Class</th><th className="num">Precision</th><th className="num">Recall</th><th className="num">F1-score</th><th className="num">Test reviews</th></tr></thead>
                    <tbody>
                      {report.map((r) => (
                        <tr key={r.sentiment}><td><b>{r.sentiment}</b></td><td className="num">{r.precision.toFixed(3)}</td><td className="num">{r.recall.toFixed(3)}</td><td className="num">{r.f1.toFixed(3)}</td><td className="num">{fmtInt(r.support)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
              <div style={{ height: 14 }} />

              <div className="grid g3">
                {SENTIMENTS.map((s) => (
                  <Card key={s} title={`Words that signal ${s.toLowerCase()}`} sub="Largest weights in the model">
                    <div style={{ height: 300 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={[...(m.top_terms[s] ?? [])].reverse()} layout="vertical" margin={{ left: 4, right: 12 }}>
                          <CartesianGrid stroke={theme.grid} horizontal={false} />
                          <XAxis type="number" tick={{ fill: theme.text, fontSize: 11 }} stroke={theme.grid} />
                          <YAxis type="category" dataKey="word" tick={{ fill: theme.text, fontSize: 11 }} width={84} stroke={theme.grid} interval={0} />
                          <Tooltip content={<ChartTip valueFormatter={(v) => Number(v).toFixed(2)} />} cursor={{ fill: "rgba(255,255,255,.06)" }} />
                          <Bar dataKey="weight" name="Weight" fill={theme.sentiment[s]} radius={[0, 4, 4, 0]} isAnimationActive={false} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                ))}
              </div>

              <Alert kind="warn" title="Limits of this model">{m.limitation}</Alert>
              <div style={{ opacity: .85, fontSize: 12.5 }}>Model source: {m.source}</div>
            </>
          );
        }}
      </Async>
    </>
  );
}
