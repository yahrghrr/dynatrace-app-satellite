import React, { useEffect, useId, useRef, useState } from "react";
import { CodeSnippet } from "@dynatrace/strato-components/content";
import { fmt, NEON } from "../data/transform";
import { QUERIES, type QueryKey } from "../data/queries";

type CSSVars = React.CSSProperties & Record<`--${string}`, string>;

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
    <section
      className="sat-panel"
      style={{ ...(accent ? ({ "--accent": accent } as CSSVars) : {}), ...(showDql ? { height: "auto" } : {}), ...style }}
    >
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
    <Panel accent={accent} query={query}>
      <div className="sat-kpi" style={{ "--accent": accent } as CSSVars}>
        <span className="sat-kpi-label">{label}</span>
        <span className="sat-kpi-value">
          {fmt(v, digits)}
          {unit && <small>{unit}</small>}
        </span>
        {spark && spark.length > 1 && <Sparkline values={spark} color={accent} height={28} />}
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
          <stop offset="0" stopColor={color} stopOpacity="0.35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${w},${height} L0,${height} Z`} fill={`url(#g${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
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
  const bandTop = [last, ...forecast].map((v, i) => `${x(n - 1 + i).toFixed(1)},${y(v + span * 0.08 * i / horizon).toFixed(1)}`);
  const bandBot = [last, ...forecast]
    .map((v, i) => `${x(n - 1 + i).toFixed(1)},${y(v - span * 0.08 * i / horizon).toFixed(1)}`)
    .reverse();
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" style={{ width: "100%", height, display: "block" }}>
        <defs>
          <linearGradient id={`a${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.45" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
          <filter id={`f${id}`} x="-10%" y="-50%" width="120%" height="200%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1="0" x2={w} y1={height * g} y2={height * g} stroke="rgba(120,180,255,0.08)" />
        ))}
        <line x1={x(n - 1)} x2={x(n - 1)} y1="0" y2={height} stroke="rgba(255,255,255,0.25)" strokeDasharray="2 4" />
        <path d={`${line} L${x(n - 1)},${height} L0,${height} Z`} fill={`url(#a${id})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2" filter={`url(#f${id})`} vectorEffect="non-scaling-stroke" />
        <polygon points={[...bandTop, ...bandBot].join(" ")} fill={color} opacity="0.12" />
        <path d={fLine} fill="none" stroke={color} strokeWidth="2" strokeDasharray="5 5" opacity="0.8" vectorEffect="non-scaling-stroke" />
        <circle cx={x(n - 1)} cy={y(last)} r="4" fill="#fff" filter={`url(#f${id})`}>
          <animate attributeName="r" values="3;6;3" dur="1.6s" repeatCount="indefinite" />
        </circle>
      </svg>
      <div style={{ position: "absolute", right: 4, top: 0, fontFamily: "var(--sat-mono)", fontSize: 10, color: NEON.dim }}>
        FORECAST ▸ {fmt(forecast[forecast.length - 1] ?? last, 1)} {unit}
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
  size = 170,
  centerLabel,
}: {
  slices: DonutSlice[];
  size?: number;
  centerLabel?: string;
}) => {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const animatedTotal = useAnimatedNumber(total);
  const r = size / 2 - 14;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: "none" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="14" />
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
                strokeDasharray={`${Math.max(0, len - 3)} ${c}`}
                strokeDashoffset={-acc}
                style={{ filter: `drop-shadow(0 0 6px ${s.color})`, transition: "all 0.8s ease" }}
              />
            );
            acc += len;
            return el;
          })}
        </g>
        <circle cx={size / 2} cy={size / 2} r={r - 18} fill="none" stroke="rgba(47,216,255,0.25)" strokeDasharray="2 6">
          <animateTransform
            attributeName="transform"
            type="rotate"
            from={`0 ${size / 2} ${size / 2}`}
            to={`360 ${size / 2} ${size / 2}`}
            dur="20s"
            repeatCount="indefinite"
          />
        </circle>
        <text x="50%" y="48%" textAnchor="middle" fill="#fff" fontFamily="var(--sat-mono)" fontSize="24" fontWeight="700">
          {fmt(animatedTotal, 0)}
        </text>
        <text x="50%" y="62%" textAnchor="middle" fill={NEON.dim} fontFamily="var(--sat-mono)" fontSize="9" letterSpacing="2">
          {centerLabel?.toUpperCase()}
        </text>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 120, flex: 1 }}>
        {slices.map((s) => (
          <div key={s.label} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
            <span className="dot" style={{ background: s.color, color: s.color }} />
            <span style={{ flex: 1, color: NEON.dim }}>{s.label}</span>
            <span style={{ fontFamily: "var(--sat-mono)", color: "#fff" }}>{fmt(s.value, 0)}</span>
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
  const ticks = Array.from({ length: 31 }, (_, i) => i / 30);
  const cx = size / 2;
  const cy = size / 2;
  return (
    <svg width="100%" viewBox={`0 0 ${size} ${size * 0.86}`} style={{ maxWidth: size * 1.4 }}>
      <g transform={`rotate(135 ${cx} ${cy})`}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="9" strokeDasharray={`${c} ${2 * Math.PI * r}`} strokeLinecap="round" />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${c * frac} ${2 * Math.PI * r}`}
          style={{ filter: `drop-shadow(0 0 6px ${color})` }}
        />
        {ticks.map((t) => {
          const a = t * arc;
          const r1 = r - 10;
          const r2 = Math.round(t * 30) % 5 === 0 ? r - 16 : r - 13;
          return (
            <line
              key={t}
              x1={cx + Math.cos(a) * r1}
              y1={cy + Math.sin(a) * r1}
              x2={cx + Math.cos(a) * r2}
              y2={cy + Math.sin(a) * r2}
              stroke={t <= frac ? color : "rgba(255,255,255,0.15)"}
              strokeWidth="1"
            />
          );
        })}
      </g>
      <text x={cx} y={cy + 4} textAnchor="middle" fill="#fff" fontFamily="var(--sat-mono)" fontWeight="700" fontSize="22">
        {fmt(v, 1)}
      </text>
      <text x={cx} y={cy + 20} textAnchor="middle" fill={NEON.dim} fontFamily="var(--sat-mono)" fontSize="9">
        {unit}
      </text>
      <text x={cx} y={size * 0.84} textAnchor="middle" fill={NEON.dim} fontFamily="var(--sat-mono)" fontSize="9" letterSpacing="1.5">
        {label.toUpperCase()}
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

export const QueryStatus = ({ isLoading, error, demo }: { isLoading: boolean; error: string | null; demo: boolean }) => {
  if (error)
    return (
      <span className="sat-error" title={error}>
        ⚠ {error}
      </span>
    );
  if (isLoading) return <span className="sat-status">▮ querying grail…</span>;
  return <span className="sat-status">{demo ? "◆ simulated" : "● grail"}</span>;
};

export const Clock = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span style={{ fontFamily: "var(--sat-mono)", fontSize: 12, color: NEON.dim, letterSpacing: "0.1em" }}>
      {now.toISOString().slice(0, 19).replace("T", " ")} UTC
    </span>
  );
};
