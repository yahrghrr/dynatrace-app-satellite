import type { Timeseries } from "@dynatrace/strato-components/charts";
import type { Rec } from "./useSatData";

export type Health = "ok" | "warn" | "crit";

export type MetricKey = "cno" | "tx" | "snr" | "clpc";

export interface MetricDef {
  key: MetricKey;
  label: string;
  short: string;
  unit: string;
  /** Classify a value. Thresholds are heuristics for the PoC and easy to tune here. */
  health: (v: number) => Health;
  /** Higher is better? Used to sort "worst" terminals. */
  higherIsBetter: boolean;
}

export const METRICS: Record<MetricKey, MetricDef> = {
  cno: {
    key: "cno",
    label: "Uplink C/N0",
    short: "C/N0",
    unit: "dB-Hz",
    health: (v) => (v >= 70 ? "ok" : v >= 64 ? "warn" : "crit"),
    higherIsBetter: true,
  },
  snr: {
    key: "snr",
    label: "Signal-to-Noise Ratio",
    short: "SNR",
    unit: "dB",
    health: (v) => (v >= 9 ? "ok" : v >= 6 ? "warn" : "crit"),
    higherIsBetter: true,
  },
  tx: {
    key: "tx",
    label: "Transmission Power",
    short: "Tx Power",
    unit: "dBm",
    health: (v) => (v <= -16 ? "ok" : v <= -11 ? "warn" : "crit"),
    higherIsBetter: false,
  },
  clpc: {
    key: "clpc",
    label: "Closed Loop Power Control",
    short: "CLPC",
    unit: "dB",
    health: (v) => (v <= 1.5 ? "ok" : v <= 3.5 ? "warn" : "crit"),
    higherIsBetter: false,
  },
};

export interface TerminalPoint {
  id: string;
  lat: number;
  lon: number;
  cno: number;
  tx: number;
  snr: number;
  clpc: number;
}

function num(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return NaN;
}

export function toTerminals(records: Rec[]): TerminalPoint[] {
  const out: TerminalPoint[] = [];
  for (const r of records) {
    const lat = num(r.Latitude);
    const lon = num(r.Longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({
      id: str(r.Transmission_ID, "?"),
      lat,
      lon,
      cno: num(r.Uplink_C_N0_dB_Hz),
      tx: num(r.Power_dB),
      // A notebook run of this query returned the field as "results[snr_cal]".
      snr: num(r.SNR_Cal ?? r["results[snr_cal]"]),
      clpc: num(r.CLPC_Adjustment_dB),
    });
  }
  return out;
}

export function healthOf(t: TerminalPoint, m: MetricKey): Health {
  const v = t[m];
  if (!Number.isFinite(v)) return "warn";
  return METRICS[m].health(v);
}

export const HEALTH_COLOR: Record<Health, string> = {
  ok: "#3fb68b",
  warn: "#d9a53c",
  crit: "#e5534b",
};

/** Muted chart palette (name kept for history; values are deliberately calm). */
export const NEON = {
  cyan: "#6a9fd8",
  blue: "#5c7fb8",
  violet: "#8d86c9",
  magenta: "#b483a8",
  green: "#3fb68b",
  amber: "#d9a53c",
  red: "#e5534b",
  text: "#e3e8ef",
  dim: "#8b95a5",
};

export function getNum(r: Rec | undefined, k: string): number {
  return r ? num(r[k]) : NaN;
}

/** Converts a DQL `timeseries` record set into Strato `Timeseries`. */
export function toTimeseries(records: Rec[], valueKey: string, nameKey?: string): Timeseries[] {
  const out: Timeseries[] = [];
  for (const r of records) {
    const tf = r.timeframe as { start: string; end: string } | undefined;
    const values = r[valueKey] as (number | null)[] | undefined;
    if (!tf || !Array.isArray(values)) continue;
    const start = new Date(tf.start).getTime();
    const intervalMs = Number(r.interval) / 1e6;
    const datapoints = values.flatMap((v, i) =>
      v === null || v === undefined
        ? []
        : [{ start: new Date(start + i * intervalMs), end: new Date(start + (i + 1) * intervalMs), value: v }],
    );
    out.push({ name: nameKey ? str(r[nameKey], valueKey) : valueKey, datapoints });
  }
  return out;
}

/** Plain numeric values of the first series. */
export function seriesValues(records: Rec[], valueKey: string): number[] {
  const values = records[0]?.[valueKey];
  return Array.isArray(values) ? (values as (number | null)[]).filter((v): v is number => typeof v === "number") : [];
}

export function fmt(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return "–";
  return v.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Safe string for a DQL record field. */
export function str(v: unknown, fallback = ""): string {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint") return String(v);
  return JSON.stringify(v);
}
