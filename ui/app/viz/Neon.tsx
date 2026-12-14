import React, { useEffect, useId, useRef, useState } from "react";
import { CodeSnippet } from "@dynatrace/strato-components/content";
import { fmt, NEON } from "../data/transform";
import { QUERIES, type QueryKey } from "../data/queries";
import { MISSING_LOOKUP_PREFIX } from "../data/useSatData";

/** Small "</> DQL" toggle used on every tile that is backed by a query. */
export const DqlToggle = ({ open, onToggle }: { open: boolean; onToggle: () => void }) => (
  <button
    type="button"
    className={`sat-dql-toggle ${open ? "active" : ""}`}
    aria-pressed={open}
    title={open ? "Hide the DQL behind this tile" : "Show the DQL behind this tile"}
    onClick={onToggle}
  >
    {"</>"} DQL
  </button>
);

export const DqlView = ({ queries }: { queries: QueryKey[] }) => (
  <div className="sat-dql">
    {queries.map((q) => (
      <CodeSnippet key={q} language="dql" size="condensed" showLineNumbers lineBreaks maxHeight={320}>
        {QUERIES[q]}
      </CodeSnippet>
    ))}
  </div>
);

export const Panel = ({
  title,
  right,
  accent,
  children,
  style,
  query,
}: {
  title?: React.ReactNode;
  right?: React.ReactNode;
  accent?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
  /** Query (or queries) that feed this tile; adds a DQL toggle. */
  query?: QueryKey | QueryKey[];
}) => {
  const [showDql, setShowDql] = useState(false);
  const queries = query === undefined ? [] : Array.isArray(query) ? query : [query];
  return (
    <section className="sat-panel" data-accent={accent} style={{ ...(showDql ? { height: "auto" } : {}), ...style }}>
      {(title || right || queries.length > 0) && (
        <div className="sat-panel-title">
          <b>{title}</b>
          <span className="sat-panel-actions">
            {right}
            {queries.length > 0 && <DqlToggle open={showDql} onToggle={() => setShowDql((v) => !v)} />}
          </span>
        </div>
      )}
      {showDql && <DqlView queries={queries} />}
      {children}
    </section>
  );
};

/** Number that eases toward its new value. */
export function useAnimatedNumber(target: number, ms = 900): number {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (!Number.isFinite(target)) {
      setValue(target);
      return;
    }
    const start = performance.now();
    const a = Number.isFinite(from.current) ? from.current : target;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (target - a) * e;
      setValue(v);
      from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

export const Kpi = ({
  label,
  value,
  unit,
  digits = 1,
  accent = NEON.cyan,
  spark,
  query,
}: {
  query?: QueryKey;
  label: string;
  value: number;
  unit?: string;
  digits?: number;
  accent?: string;
  spark?: number[];
}) => {
  const v = useAnimatedNumber(value);
  return (
    <Panel query={query} title={label}>
      <div className="sat-kpi">
        <span className="sat-kpi-value">
          {fmt(v, digits)}
          {unit && <small>{unit}</small>}
        </span>
        {spark && spark.length > 1 && <Sparkline values={spark} color={accent} height={26} />}
      </div>
    </Panel>
  );
};

export const Sparkline = ({ values, color, height = 40 }: { values: number[]; color: string; height?: number }) => {
  const id = useId().replace(/:/g, "");
  const w = 200;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, height - 2 - ((v - min) / span) * (height - 4)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" style={{ width: "100%", height }}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.18" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${w},${height} L0,${height} Z`} fill={`url(#g${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

/**
 * Area chart with a dashed naive forecast (linear trend over the last third of the window),
 * standing in for the Davis forecast tiles of the original dashboard.
 */
export const TrendChart = ({
  values,
  color,
  height = 120,
  unit,
}: {
  values: number[];
  color: string;
  height?: number;
  unit?: string;
}) => {
  const id = useId().replace(/:/g, "");
  if (values.length < 3) return <div className="sat-status">No data</div>;
  const n = values.length;
  const horizon = Math.round(n * 0.25);
  const tail = values.slice(-Math.max(6, Math.round(n / 3)));
  const xs = tail.map((_, i) => i);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = tail.reduce((a, b) => a + b, 0) / tail.length;
  const slope =
    xs.reduce((s, x, i) => s + (x - mx) * (tail[i] - my), 0) / (xs.reduce((s, x) => s + (x - mx) ** 2, 0) || 1);
  const last = values[n - 1];
  const forecast = Array.from({ length: horizon }, (_, i) => last + slope * (i + 1));
  const all = [...values, ...forecast];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const w = 600;
  const total = n + horizon - 1;
  const x = (i: number) => (i / total) * w;
  const y = (v: number) => height - 6 - ((v - min) / span) * (height - 14);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const fLine = [last, ...forecast].map((v, i) => `${i ? "L" : "M"}${x(n - 1 + i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" style={{ width: "100%", height, display: "block" }}>
        <defs>
          <linearGradient id={`a${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.2" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1="0" x2={w} y1={height * g} y2={height * g} stroke="rgba(255,255,255,0.05)" vectorEffect="non-scaling-stroke" />
        ))}
        <line x1={x(n - 1)} x2={x(n - 1)} y1="0" y2={height} stroke="rgba(255,255,255,0.15)" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
        <path d={`${line} L${x(n - 1)},${height} L0,${height} Z`} fill={`url(#a${id})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <path d={fLine} fill="none" stroke={color} strokeWidth="1.5" strokeDasharray="4 4" opacity="0.6" vectorEffect="non-scaling-stroke" />
      </svg>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: NEON.dim, marginTop: 4 }}>
        <span>Last {fmt(last, 1)} {unit}</span>
        <span>Forecast {fmt(forecast[forecast.length - 1] ?? last, 1)} {unit}</span>
      </div>
    </div>
  );
};

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export const NeonDonut = ({
  slices,
  size = 140,
  centerLabel,
}: {
  slices: DonutSlice[];
  size?: number;
  centerLabel?: string;
}) => {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const animatedTotal = useAnimatedNumber(total);
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: "none" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="12" />
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {slices.map((s) => {
            const len = total ? (s.value / total) * c : 0;
            const el = (
              <circle
                key={s.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth="12"
                strokeDasharray={`${Math.max(0, len - 2)} ${c}`}
                strokeDashoffset={-acc}
                style={{ transition: "all 0.6s ease" }}
              />
            );
            acc += len;
            return el;
          })}
        </g>
        <text x="50%" y="50%" textAnchor="middle" fill={NEON.text} fontSize="22" fontWeight="600">
          {fmt(animatedTotal, 0)}
        </text>
        <text x="50%" y="64%" textAnchor="middle" fill={NEON.dim} fontSize="11">
          {centerLabel}
        </text>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0, flex: 1 }}>
        {slices.map((s) => (
          <div key={s.label} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, minWidth: 0 }}>
            <span className="dot" style={{ background: s.color }} />
            <span style={{ flex: 1, color: NEON.dim, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.label}</span>
            <span style={{ color: NEON.text, fontVariantNumeric: "tabular-nums" }}>{fmt(s.value, 0)}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const RadialGauge = ({
  value,
  min,
  max,
  label,
  unit,
  color,
  size = 150,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  unit: string;
  color: string;
  size?: number;
}) => {
  const v = useAnimatedNumber(value);
  const frac = Number.isFinite(v) ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0;
  const r = size / 2 - 12;
  const arc = Math.PI * 1.5;
  const c = r * arc;
  const cx = size / 2;
  const cy = size / 2;
  return (
    <svg role="img" aria-label={label} width="100%" viewBox={`0 0 ${size} ${size * 0.86}`} style={{ maxWidth: size * 1.4, display: "block", margin: "0 auto" }}>
      <g transform={`rotate(135 ${cx} ${cy})`}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="8" strokeDasharray={`${c} ${2 * Math.PI * r}`} strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${c * frac} ${2 * Math.PI * r}`} />
      </g>
      <text x={cx} y={cy + 4} textAnchor="middle" fill={NEON.text} fontWeight="600" fontSize="22">
        {fmt(v, 1)}
      </text>
      <text x={cx} y={cy + 20} textAnchor="middle" fill={NEON.dim} fontSize="10">
        {unit}
      </text>
    </svg>
  );
};

export const Chips = <T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) => (
  <div className="sat-chips" role="radiogroup">
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        role="radio"
        aria-checked={o.value === value}
        className={`sat-chip ${o.value === value ? "active" : ""}`}
        onClick={() => onChange(o.value)}
      >
        {o.label}
      </button>
    ))}
  </div>
);

/** Shown in a tile header only when there is something to say: loading or an error. */
export const QueryStatus = ({ isLoading, error }: { isLoading: boolean; error: string | null; demo?: boolean }) => {
  if (error)
    return (
      <span className={error.startsWith(MISSING_LOOKUP_PREFIX) ? "sat-notice" : "sat-error"} title={error}>
        ⚠ {error}
      </span>
    );
  if (isLoading) return <span className="sat-status">Loading…</span>;
  return null;
};

export const Clock = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="sat-status" style={{ fontVariantNumeric: "tabular-nums" }}>
      {now.toISOString().slice(0, 19).replace("T", " ")} UTC
    </span>
  );
};
