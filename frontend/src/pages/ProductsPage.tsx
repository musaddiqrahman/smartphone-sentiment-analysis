import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend as RLegend, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { api } from "../api/client";
import type { ProductRow } from "../api/types";
import { useAnalysis } from "../lib/AnalysisContext";
import { useFetch } from "../lib/useFetch";
import { cx, fmtInt, fmtNet, fmtPct } from "../lib/utils";
import { netColor, theme } from "../theme";
import { Alert, Async, Card, ChartTip, EmptyState, Kpi, Legend, PageHeader } from "../components/ui";

function SplitBar({ row }: { row: ProductRow }) {
  return (
    <div className="bar-cell" title={`${fmtPct(row.pos)} positive, ${fmtPct(row.neu)} neutral, ${fmtPct(row.neg)} negative`}>
      <div className="track" style={{ display: "flex" }}>
        <div className="fill" style={{ width: `${row.pos}%`, background: theme.sentiment.Positive, borderRadius: 0 }} />
        <div className="fill" style={{ width: `${row.neu}%`, background: theme.sentiment.Neutral, borderRadius: 0 }} />
        <div className="fill" style={{ width: `${row.neg}%`, background: theme.sentiment.Negative, borderRadius: 0 }} />
      </div>
    </div>
  );
}

export function ProductsPage() {
  const { analysis, filters } = useAnalysis();
  const id = analysis?.id ?? "";
  const [minReviews, setMinReviews] = useState(5);
  const [picked, setPicked] = useState<string[]>([]);
  const products = useFetch((s) => api.products(id, filters, minReviews, s), [id, filters, minReviews], !!analysis?.meta.has_product);
  const names = useMemo(() => (products.data?.products ?? []).map((p) => p.product), [products.data]);

  // Keep the selection valid: drop products that disappeared, start with the two biggest.
  useEffect(() => {
    if (!products.data) return;
    setPicked((current) => {
      const still = current.filter((p) => names.includes(p));
      if (still.length > 0) return still.length === current.length ? current : still;
      return [...products.data!.products].sort((a, b) => b.total - a.total).slice(0, 2).map((p) => p.product);
    });
  }, [products.data, names]);

  const compare = useFetch((s) => api.compare(id, filters, picked, s), [id, filters, picked], !!analysis?.meta.has_product && picked.length > 0);

  if (!analysis) return <EmptyState title="No reviews yet" text="Upload a CSV to compare phone models." />;
  if (!analysis.meta.has_product) {
    return (
      <>
        <PageHeader title="Phone comparison" />
        <Alert kind="warn" title="No product column">Upload again and choose the column that holds the phone name to compare models.</Alert>
      </>
    );
  }

  const toggle = (name: string) =>
    setPicked((cur) => (cur.includes(name) ? cur.filter((p) => p !== name) : cur.length >= 6 ? cur : [...cur, name]));

  return (
    <>
      <PageHeader title="Phone comparison" text="Which phones customers like most, how big each sample is, and where two phones differ." />
      <Card title="Minimum reviews per phone" sub="Hide phones with too few reviews to be trusted">
        <div className="row">
          <input type="range" min={1} max={100} value={minReviews} onChange={(e) => setMinReviews(Number(e.target.value))} style={{ maxWidth: 360 }} aria-label="Minimum reviews per phone" />
          <b className="mono">{minReviews}</b>
        </div>
      </Card>
      <div style={{ height: 14 }} />

      <Async state={products}>
        {({ products: rows }) => rows.length === 0 ? (
          <EmptyState title="No phones to show" text="No phone has enough reviews with the current filters. Lower the minimum or reset the filters." action={<span />} />
        ) : (
          <>
            <div className="grid g3">
              <Kpi label="Best rated" value={rows[0].product} hint={`Net ${fmtNet(rows[0].net)} from ${fmtInt(rows[0].total)} reviews`} accent={theme.sentiment.Positive} />
              <Kpi label="Weakest" value={rows[rows.length - 1].product} hint={`Net ${fmtNet(rows[rows.length - 1].net)} from ${fmtInt(rows[rows.length - 1].total)} reviews`} accent={theme.sentiment.Negative} />
              <Kpi label="Most reviewed" value={[...rows].sort((a, b) => b.total - a.total)[0].product} hint={`${fmtInt(Math.max(...rows.map((r) => r.total)))} reviews`} />
            </div>

            <div className="grid g21">
              <Card title="Ranking" sub="Sorted by net sentiment. A high score from very few reviews is not reliable.">
                <div className="table-wrap" style={{ maxHeight: 420 }}>
                  <table>
                    <thead>
                      <tr><th>#</th><th>Phone</th><th className="num">Reviews</th><th>Mix</th><th className="num">Net</th><th>Top complaint</th><th>Top praise</th></tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={r.product}>
                          <td>{i + 1}</td>
                          <td><b>{r.product}</b></td>
                          <td className="num">{fmtInt(r.total)}</td>
                          <td><SplitBar row={r} /></td>
                          <td className="num" style={{ color: netColor(r.net), fontWeight: 700 }}>{fmtNet(r.net)}</td>
                          <td>{r.top_complaint ? `${r.top_complaint.aspect} (${r.top_complaint.mentions})` : "–"}</td>
                          <td>{r.top_praise ? `${r.top_praise.aspect} (${r.top_praise.mentions})` : "–"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Legend items={[{ label: "Positive", color: theme.sentiment.Positive }, { label: "Neutral", color: theme.sentiment.Neutral }, { label: "Negative", color: theme.sentiment.Negative }]} />
              </Card>
              <Card title="Popularity vs satisfaction" sub="Right = more reviews, up = happier customers">
                <div style={{ height: 360 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 10, right: 16, bottom: 22, left: 0 }}>
                      <CartesianGrid stroke={theme.grid} />
                      <XAxis type="number" dataKey="total" name="Reviews" tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} label={{ value: "Reviews", position: "insideBottom", offset: -12, fill: theme.text }} />
                      <YAxis type="number" dataKey="net" name="Net sentiment" tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} width={44} domain={[-100, 100]} />
                      <ZAxis type="number" dataKey="avg_confidence" range={[90, 400]} name="Confidence" />
                      <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const p = payload[0].payload as ProductRow;
                        return <div className="chart-tip"><b>{p.product}</b><div>{fmtInt(p.total)} reviews</div><div>Net {fmtNet(p.net)}</div><div>Confidence {p.avg_confidence}%</div></div>;
                      }} />
                      {rows.map((r, i) => (
                        <Scatter key={r.product} name={r.product} data={[r]} fill={theme.palette[i % theme.palette.length]} isAnimationActive={false} />
                      ))}
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            <Card title="Head-to-head" sub="Pick up to 6 phones. The first two picked are compared topic by topic.">
              <div className="chips" style={{ marginBottom: 12 }}>
                {names.map((n) => (
                  <button key={n} className={cx("chip", picked.includes(n) && "on")} aria-pressed={picked.includes(n)} onClick={() => toggle(n)} disabled={!picked.includes(n) && picked.length >= 6}>{n}</button>
                ))}
              </div>
              {picked.length === 0 ? <div>Select at least one phone.</div> : (
                <Async state={compare}>
                  {(c) => <CompareView data={c} picked={picked} />}
                </Async>
              )}
            </Card>
          </>
        )}
      </Async>
    </>
  );
}

function CompareView({ data, picked }: { data: import("../api/types").CompareResult; picked: string[] }) {
  const shared = data.aspects.filter((a) => data.series.every((s) => s.scores[a] && s.scores[a].mentions >= data.min_mentions));
  const radarData = shared.map((a) => {
    const row: Record<string, string | number> = { aspect: a };
    data.series.forEach((s) => { row[s.product] = s.scores[a].score; });
    return row;
  });
  const barData = data.aspects.map((a) => {
    const row: Record<string, string | number | null> = { aspect: a };
    data.series.forEach((s) => { row[s.product] = s.scores[a] ? s.scores[a].net : null; });
    return row;
  });
  if (data.aspects.length === 0) return <div>Not enough topic mentions for these phones. Try phones with more reviews.</div>;
  return (
    <div className="stack">
      <div className="grid g2" style={{ marginBottom: 0 }}>
        <div>
          <h3 style={{ marginBottom: 4 }}>Net sentiment by topic</h3>
          <div style={{ height: 320 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                <CartesianGrid stroke={theme.grid} vertical={false} />
                <XAxis dataKey="aspect" tick={{ fill: theme.text, fontSize: 11 }} stroke={theme.grid} interval={0} angle={-25} textAnchor="end" height={60} />
                <YAxis tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} width={40} domain={[-100, 100]} />
                <Tooltip content={<ChartTip valueFormatter={(v) => (v == null ? "no mentions" : fmtNet(Number(v)))} />} cursor={{ fill: "rgba(255,255,255,.06)" }} />
                <RLegend wrapperStyle={{ color: theme.text }} />
                {picked.map((p, i) => <Bar key={p} dataKey={p} fill={theme.palette[i % theme.palette.length]} radius={[4, 4, 0, 0]} isAnimationActive={false} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div>
          <h3 style={{ marginBottom: 4 }}>Topic radar</h3>
          {shared.length >= 3 ? (
            <div style={{ height: 320 }}>
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} outerRadius="72%">
                  <PolarGrid stroke={theme.grid} />
                  <PolarAngleAxis dataKey="aspect" tick={{ fill: theme.text, fontSize: 12 }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={{ fill: theme.text, fontSize: 10 }} stroke={theme.grid} />
                  <Tooltip content={<ChartTip valueFormatter={(v) => `${Number(v).toFixed(0)} / 100`} />} />
                  <RLegend wrapperStyle={{ color: theme.text }} />
                  {picked.map((p, i) => (
                    <Radar key={p} name={p} dataKey={p} stroke={theme.palette[i % theme.palette.length]} fill={theme.palette[i % theme.palette.length]} fillOpacity={0.22} isAnimationActive={false} />
                  ))}
                </RadarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div style={{ opacity: .9 }}>The radar needs at least 3 topics that every selected phone has enough mentions for.</div>
          )}
        </div>
      </div>
      {data.edges.length > 0 && picked.length >= 2 && (
        <div>
          <h3>{picked[0]} vs {picked[1]}</h3>
          <div className="sub">Net sentiment per topic. Positive difference means {picked[0]} is liked more.</div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Topic</th><th className="num">{picked[0]}</th><th className="num">{picked[1]}</th><th className="num">Difference</th><th>Better</th></tr></thead>
              <tbody>
                {data.edges.map((e) => (
                  <tr key={e.aspect}>
                    <td><b>{e.aspect}</b></td>
                    <td className="num">{fmtNet(e.a_net)}</td>
                    <td className="num">{fmtNet(e.b_net)}</td>
                    <td className="num" style={{ color: e.diff === 0 ? undefined : e.diff > 0 ? theme.sentiment.Positive : theme.sentiment.Negative, fontWeight: 700 }}>{fmtNet(e.diff)}</td>
                    <td>{e.diff === 0 ? "Equal" : e.diff > 0 ? picked[0] : picked[1]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
