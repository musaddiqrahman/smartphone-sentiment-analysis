import { Area, AreaChart, Bar, CartesianGrid, Cell, ComposedChart, Legend as RLegend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Counts, Overview, Trend } from "../api/types";
import { SENTIMENTS } from "../api/types";
import { theme } from "../theme";
import { fmtInt, shortDate } from "../lib/utils";
import { ChartTip } from "./ui";

const axisTick = { fill: theme.text, fontSize: 12 };

/** Semicircle gauge. `min`..`max` is the scale; the arc is coloured by `color`. */
export function Gauge({ value, min, max, color, label, format }: {
  value: number; min: number; max: number; color: string; label: string; format: (v: number) => string;
}) {
  const clamped = Math.max(min, Math.min(max, value));
  const ratio = (clamped - min) / (max - min || 1);
  const R = 80, CX = 100, CY = 100;
  const point = (r: number) => {
    const angle = Math.PI * (1 - r); // 180deg (left) -> 0deg (right)
    return [CX + R * Math.cos(angle), CY - R * Math.sin(angle)] as const;
  };
  const [sx, sy] = point(0);
  const [ex, ey] = point(1);
  const [vx, vy] = point(ratio);
  return (
    <div role="img" aria-label={`${label}: ${format(value)}`} style={{ textAlign: "center" }}>
      <svg viewBox="0 0 200 120" style={{ width: "100%", maxWidth: 260 }}>
        <path d={`M ${sx} ${sy} A ${R} ${R} 0 0 1 ${ex} ${ey}`} fill="none" stroke="rgba(255,255,255,.16)" strokeWidth={16} strokeLinecap="round" />
        {ratio > 0.001 && (
          <path d={`M ${sx} ${sy} A ${R} ${R} 0 0 1 ${vx} ${vy}`} fill="none" stroke={color} strokeWidth={16} strokeLinecap="round" />
        )}
        <text x={CX} y={CY - 8} textAnchor="middle" fontSize={30} fontWeight={700} fill={theme.text}>{format(value)}</text>
        <text x={sx} y={CY + 16} textAnchor="middle" fontSize={11} fill={theme.text}>{format(min)}</text>
        <text x={ex} y={CY + 16} textAnchor="middle" fontSize={11} fill={theme.text}>{format(max)}</text>
      </svg>
      <div style={{ fontSize: 13 }}>{label}</div>
    </div>
  );
}

export function Donut({ counts, total }: { counts: Counts; total: number }) {
  const data = SENTIMENTS.map((s) => ({ name: s, value: counts[s] }));
  return (
    <div style={{ position: "relative", height: 250 }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={2} stroke="none" isAnimationActive={false}>
            {data.map((d) => <Cell key={d.name} fill={theme.sentiment[d.name]} />)}
          </Pie>
          <Tooltip content={<ChartTip valueFormatter={(v) => `${fmtInt(Number(v))} (${total ? ((Number(v) / total) * 100).toFixed(1) : 0}%)`} />} />
          <RLegend wrapperStyle={{ color: theme.text }} />
        </PieChart>
      </ResponsiveContainer>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none", paddingBottom: 26 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 26, fontWeight: 700 }} className="mono">{fmtInt(total)}</div>
          <div style={{ fontSize: 12 }}>reviews</div>
        </div>
      </div>
    </div>
  );
}

export function ConfidenceCurves({ data }: { data: Overview["confidence_curves"] }) {
  return (
    <div style={{ height: 270 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 6 }}>
          <defs>
            {SENTIMENTS.map((s) => (
              <linearGradient id={`conf-${s}`} key={s} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={theme.sentiment[s]} stopOpacity={0.55} />
                <stop offset="100%" stopColor={theme.sentiment[s]} stopOpacity={0.03} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke={theme.grid} vertical={false} />
          <XAxis dataKey="x" tick={axisTick} tickFormatter={(v) => `${v}%`} stroke={theme.grid} type="number" domain={[0, 100]} />
          <YAxis tick={axisTick} stroke={theme.grid} width={36} allowDecimals={false} />
          <Tooltip content={<ChartTip labelFormatter={(l) => `Confidence ≈ ${l}%`} valueFormatter={(v) => `${v} reviews`} />} />
          <RLegend wrapperStyle={{ color: theme.text }} />
          {SENTIMENTS.map((s) => (
            <Area key={s} type="monotone" dataKey={s} stroke={theme.sentiment[s]} strokeWidth={2.4} fill={`url(#conf-${s})`} dot={false} isAnimationActive={false} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendChart({ trend }: { trend: Trend }) {
  const data = trend.points.map((p) => ({ ...p, label: p.date }));
  return (
    <div style={{ height: 300 }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 6 }}>
          <CartesianGrid stroke={theme.grid} vertical={false} />
          <XAxis dataKey="label" tick={axisTick} tickFormatter={shortDate} stroke={theme.grid} minTickGap={24} />
          <YAxis yAxisId="n" tick={axisTick} stroke={theme.grid} width={40} allowDecimals={false} />
          <YAxis yAxisId="p" orientation="right" tick={axisTick} stroke={theme.grid} width={44} domain={[-100, 100]} tickFormatter={(v) => `${v}`} />
          <Tooltip content={<ChartTip labelFormatter={(l) => shortDate(String(l))} valueFormatter={(v, n) => (v == null ? "–" : n === "Net score" ? Number(v).toFixed(1) : String(v))} />} />
          <RLegend wrapperStyle={{ color: theme.text }} />
          <Bar yAxisId="n" dataKey="total" name="Reviews" fill="rgba(148,163,184,.35)" isAnimationActive={false} />
          <Line yAxisId="p" type="monotone" dataKey="net" name="Net score" stroke={theme.blue} strokeWidth={3} dot={false} connectNulls isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SentimentShareTrend({ trend }: { trend: Trend }) {
  const data = trend.points.map((p) => ({ date: p.date, Positive: p.pos_pct, Neutral: p.neu_pct, Negative: p.neg_pct }));
  return (
    <div style={{ height: 260 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 6 }}>
          <CartesianGrid stroke={theme.grid} vertical={false} />
          <XAxis dataKey="date" tick={axisTick} tickFormatter={shortDate} stroke={theme.grid} minTickGap={24} />
          <YAxis tick={axisTick} stroke={theme.grid} width={44} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} allowDataOverflow tickFormatter={(v) => `${Math.round(Number(v))}%`} />
          <Tooltip content={<ChartTip labelFormatter={(l) => shortDate(String(l))} valueFormatter={(v) => (v == null ? "–" : `${Number(v).toFixed(1)}%`)} />} />
          <RLegend wrapperStyle={{ color: theme.text }} />
          {SENTIMENTS.map((s) => (
            <Area key={s} type="monotone" dataKey={s} stackId="1" stroke={theme.sentiment[s]} fill={theme.sentiment[s]} fillOpacity={0.55} dot={false} connectNulls isAnimationActive={false} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
