import type { QueryKey } from "./queries";

/**
 * Demo-mode data. Every generator returns records with the same field names the live DQL
 * returns, so the views have a single code path. Values are synthetic: terminal sites are
 * scattered around Malaysian towns, and a moving "rain-fade" cell degrades the link budget
 * of terminals underneath it so the globe has something to show.
 */

type Rec = Record<string, unknown>;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
}

/** [lat, lon, spread (deg), weight] */
const SITES: [number, number, number, number][] = [
  [3.1, 101.62, 0.25, 70], // Klang Valley
  [5.4, 100.33, 0.15, 30], // Penang
  [1.5, 103.75, 0.2, 35], // Johor Bahru
  [4.6, 101.08, 0.2, 20], // Ipoh
  [3.81, 103.33, 0.2, 18], // Kuantan
  [6.12, 102.24, 0.18, 16], // Kota Bharu
  [5.33, 103.14, 0.15, 14], // Kuala Terengganu
  [2.2, 102.25, 0.12, 14], // Melaka
  [6.12, 100.37, 0.15, 14], // Alor Setar
  [4.2, 102.1, 0.6, 30], // Pahang interior
  [1.55, 110.35, 0.2, 40], // Kuching
  [2.29, 111.83, 0.2, 25], // Sibu
  [3.17, 113.04, 0.2, 22], // Bintulu
  [4.4, 114.0, 0.2, 24], // Miri
  [2.6, 113.4, 0.9, 80], // Sarawak interior
  [3.3, 115.4, 0.35, 30], // Ulu Baram / Bario
  [5.98, 116.07, 0.2, 40], // Kota Kinabalu
  [5.84, 118.07, 0.2, 22], // Sandakan
  [4.25, 117.89, 0.2, 22], // Tawau
  [5.3, 116.7, 0.55, 55], // Sabah interior
  [4.95, 115.5, 0.15, 10], // Lawas
];

interface Terminal {
  id: string;
  sn: string;
  lat: number;
  lon: number;
  baseCno: number;
  baseSnr: number;
  baseTx: number;
  chassis: number;
  pp: number;
  blade: number;
}

let terminalsCache: Terminal[] | null = null;

export function mockTerminals(): Terminal[] {
  if (terminalsCache) return terminalsCache;
  const r = rng(91_5);
  const total = SITES.reduce((s, x) => s + x[3], 0);
  const out: Terminal[] = [];
  let id = 1001;
  for (const [lat, lon, spread, w] of SITES) {
    const n = Math.round((w / total) * 680);
    for (let i = 0; i < n; i++) {
      out.push({
        id: String(id),
        sn: String(580_000_000 + Math.floor(r() * 9_999_999)),
        lat: lat + gauss(r) * spread * 0.6,
        lon: lon + gauss(r) * spread,
        baseCno: 74 + gauss(r) * 3,
        baseSnr: 12.5 + gauss(r) * 1.6,
        baseTx: -22 + gauss(r) * 3.5,
        chassis: 1 + Math.floor(r() * 6),
        pp: 1 + Math.floor(r() * 8),
        blade: 1 + Math.floor(r() * 60),
      });
      id += 1 + Math.floor(r() * 9);
    }
  }
  terminalsCache = out;
  return out;
}

/** Rain-fade cell drifting slowly across Borneo and the peninsula. */
export function stormCenter(tick: number): { lat: number; lon: number; radius: number } {
  const t = tick * 0.06;
  return {
    lat: 3.6 + Math.sin(t * 0.7) * 1.6,
    lon: 108.5 + Math.sin(t * 0.35) * 7.5,
    radius: 1.6 + Math.sin(t * 1.3) * 0.4,
  };
}

function fade(t: Terminal, tick: number): number {
  const s = stormCenter(tick);
  const d = Math.hypot(t.lat - s.lat, t.lon - s.lon);
  return Math.max(0, 1 - d / s.radius);
}

function terminalMap(tick: number): Rec[] {
  const r = rng(tick * 7919 + 13);
  return mockTerminals().map((t) => {
    const f = fade(t, tick);
    const chronic = Number(t.id) % 53 === 0 ? 1 : 0; // a few permanently bad sites
    const cno = t.baseCno - f * 14 - chronic * 11 + gauss(r) * 0.6;
    const snr = t.baseSnr - f * 8 - chronic * 6 + gauss(r) * 0.3;
    const clpc = Math.max(0, f * 5.5 + chronic * 3 + gauss(r) * 0.25);
    const tx = t.baseTx + clpc * 1.8 + gauss(r) * 0.4;
    return {
      Transmission_ID: t.id,
      Latitude: t.lat,
      Longitude: t.lon,
      Uplink_C_N0_dB_Hz: round(cno, 2),
      Power_dB: round(tx, 1),
      SNR_Cal: round(snr, 2),
      CLPC_Adjustment_dB: round(clpc, 2),
    };
  });
}

function round(v: number, d: number) {
  const m = 10 ** d;
  return Math.round(v * m) / m;
}

function series(
  tick: number,
  tfMs: number,
  name: string,
  base: number,
  amp: number,
  noise: number,
  seed: number,
): Rec {
  const points = 60;
  const intervalMs = tfMs / points;
  const end = Math.floor(Date.now() / intervalMs) * intervalMs;
  const start = end - tfMs;
  const r = rng(seed + Math.floor(end / intervalMs));
  const values: number[] = [];
  for (let i = 0; i < points; i++) {
    const ts = start + i * intervalMs;
    const day = Math.sin(((ts / 3600e3) % 24) / 24 * Math.PI * 2 - 1.2);
    values.push(round(base + amp * day + gauss(r) * noise + Math.sin(tick * 0.4 + i * 0.3) * noise * 0.4, 2));
  }
  return {
    timeframe: { start: new Date(start).toISOString(), end: new Date(end).toISOString() },
    interval: String(intervalMs * 1e6),
    [name]: values,
  };
}

function kpis(tick: number): Rec[] {
  const rows = terminalMap(tick);
  const avg = (k: string) => rows.reduce((s, x) => s + Number(x[k]), 0) / rows.length;
  const max = (k: string) => Math.max(...rows.map((x) => Number(x[k])));
  const r = rng(tick + 5);
  return [
    {
      snr_cal: round(avg("SNR_Cal"), 2),
      up_cno: round(max("Uplink_C_N0_dB_Hz"), 2),
      tx_power: round(max("Power_dB"), 1),
      power_adjustment_db: round(max("CLPC_Adjustment_dB"), 2),
      downstream_kbps: round(8420 + gauss(r) * 260, 0),
      upstream_kbps: round(1870 + gauss(r) * 90, 0),
    },
  ];
}

function terminalStatus(tick: number): Rec[] {
  const rows = terminalMap(tick);
  const bad = rows.filter((x) => Number(x.SNR_Cal) < 6).length;
  const acq = Math.round(bad * 0.6) + 4;
  return [
    { status: "UCP", terminals: rows.length - bad - 9 },
    { status: "ACQ", terminals: acq },
    { status: "LL_", terminals: bad - acq + 9 > 0 ? bad - acq + 9 : 3 },
  ];
}

function alertsBySeverity(tick: number): Rec[] {
  const r = rng(tick * 31 + 2);
  const storm = Math.round(stormCenter(tick).radius * 40);
  return [
    { device_type: "netmodem", error_severity: "EVTWarning", "count()": 380 + storm + Math.floor(r() * 30) },
    { device_type: "netmodem", error_severity: "EVTAlarm", "count()": 14 + Math.floor(storm / 6) },
    { device_type: "PPBlade", error_severity: "EVTWarning", "count()": 96 + Math.floor(r() * 12) },
    { device_type: "PPBlade", error_severity: "EVTAlarm", "count()": 6 + Math.floor(r() * 3) },
    { device_type: "chassis", error_severity: "EVTWarning", "count()": 8 + Math.floor(r() * 3) },
    { device_type: "chassis", error_severity: "EVTAlarm", "count()": 2 },
  ];
}

function offlineByEventLevel(tick: number): Rec[] {
  const r = rng(tick * 17 + 3);
  return [
    { event_level: "WARN", offline: 180 + Math.floor(r() * 40) },
    { event_level: "INFO", offline: 95 + Math.floor(r() * 20) },
    { event_level: "ERROR", offline: 14 + Math.floor(r() * 8) },
  ];
}

const CHASSIS_REASONS: Record<string, string[]> = {
  OK: ["Re-gained contact with chassis", "PP state changed to OK.", "Server time is synchronized."],
  WARNING: ["Chassis fan speed above threshold", "Power supply redundancy degraded", "Line card temperature high"],
  ALARM: ["Lost contact with chassis", "Reference clock lost"],
};

function chassisRows(tick: number): Rec[] {
  const r = rng(Math.floor(tick / 3) * 101 + 7);
  const out: Rec[] = [];
  for (let c = 1; c <= 12; c++) {
    const roll = r();
    const state = roll < 0.12 ? "ALARM" : roll < 0.4 ? "WARNING" : "OK";
    const reasons = CHASSIS_REASONS[state];
    out.push({
      chassis_id: String(c),
      count: 1 + Math.floor(r() * (state === "OK" ? 6 : 30)),
      current_state: state,
      reason: reasons[Math.floor(r() * reasons.length)],
    });
  }
  return out;
}

function chassisStatus(tick: number): Rec[] {
  const counts: Record<string, number> = {};
  for (const row of chassisRows(tick)) {
    const s = String(row.current_state);
    counts[s] = (counts[s] ?? 0) + Number(row.count);
  }
  return Object.entries(counts).map(([current_state, count]) => ({ current_state, count }));
}

function bladeErrors(tick: number): Rec[] {
  const r = rng(Math.floor(tick / 2) * 53 + 11);
  const out: Rec[] = [];
  for (let pp = 1; pp <= 8; pp++) {
    for (let b = 1; b <= 8; b++) {
      const blade = (pp - 1) * 8 + b;
      const roll = r();
      const state = roll < 0.06 ? "ALARM" : roll < 0.22 ? "WARNING" : "OK";
      const name = `MSSCJY-SL-PP-${String(blade).padStart(2, "0")}`;
      out.push({
        device_type: "PPBlade",
        error_severity: state === "OK" ? "EVTCleared" : state === "ALARM" ? "EVTAlarm" : "EVTWarning",
        current_state: state,
        pp_id: String(pp),
        blade_id: String(blade),
        chassis_id: String(1 + Math.floor((blade - 1) / 11)),
        reason:
          state === "OK"
            ? `PP blade '${name}' is up.`
            : state === "ALARM"
              ? `PP blade '${name}' is down.`
              : `PP blade '${name}' CPU load high.`,
        Count: 1 + Math.floor(r() * (state === "OK" ? 4 : 20)),
      });
    }
  }
  return out.sort((a, b) => Number(b.Count) - Number(a.Count));
}

const ERROR_TYPES = ["54", "57", "11", "44", "55", "45", "7", "76"];

function terminalEvents(tick: number): Rec[] {
  const rows = terminalMap(tick)
    .slice()
    .sort((a, b) => Number(a.SNR_Cal) - Number(b.SNR_Cal))
    .slice(0, 40);
  const terms = new Map(mockTerminals().map((t) => [t.id, t]));
  const r = rng(tick * 3 + 1);
  return rows.map((row) => {
    const t = terms.get(String(row.Transmission_ID));
    const snr = Number(row.SNR_Cal);
    const sev = snr < 5 ? "EVTAlarm" : snr < 8 ? "EVTWarning" : "EVTCleared";
    return {
      device_type: "netmodem",
      error_severity: sev,
      modem_sn: t?.sn ?? "",
      current_state: sev === "EVTAlarm" ? "ALARM" : sev === "EVTWarning" ? "WARNING" : "OK",
      error_type: ERROR_TYPES[Math.floor(r() * ERROR_TYPES.length)],
      name: `Remote ${String(row.Transmission_ID)}`,
      pp_id: String(t?.pp ?? 1),
      blade_id: String(t?.blade ?? 1),
      chassis_id: String(t?.chassis ?? 1),
      reason:
        sev === "EVTAlarm"
          ? `Remote ${String(row.Transmission_ID)} out of network: downstream SNR ${snr.toFixed(1)} dB`
          : sev === "EVTWarning"
            ? `Remote ${String(row.Transmission_ID)} uplink C/N0 low (${Number(row.Uplink_C_N0_dB_Hz).toFixed(1)} dB-Hz)`
            : `Remote ${String(row.Transmission_ID)} recovered`,
      Count: 1 + Math.floor(r() * 25),
    };
  });
}

const SERVERS = [
  "MSSCJY-SV-NMS-SEVT-01",
  "MSSCJY-SV-NMS-SEVT-02",
  "MSSCJY-SV-NMS-SEVT-03",
  "MSSCJY-SV-NMS-SEVT-04",
  "MSSCJY-SV-NMS-SEVT-05",
  "MSSCJY-SV-NMS-SEVT-06",
  "MSSCJY-SV-NMS-CFG-01",
  "MSSCJY-SV-NMS-CFG-02",
  "MSSCJY-SV-NMS-MON-01",
  "MSSCJY-SV-NMS-MON-02",
  "MSSCJY-SV-NMS-LAT-01",
  "MSSCJY-SV-NMS-DB-01",
  "MSSCJY-SV-NMS-DB-02",
  "MSSCJY-SV-PP-GW-01",
  "MSSCJY-SV-PP-GW-02",
  "MSSCJY-SV-NMS-WEB-01",
];

function serverHealth(tick: number): Rec[] {
  const bad = Math.floor(tick / 4) % SERVERS.length;
  return SERVERS.map((name, i) => ({
    health: i === bad || i === 11 - (Math.floor(tick / 9) % 3) ? "unhealthy" : "healthy",
    id: `HOST-${(0xa364fd71d2 + i * 977).toString(16).toUpperCase()}`,
    name,
    "event.id": i === bad ? `P-2612${String(100 + i)}` : null,
    "event.kind": i === bad ? "DAVIS_PROBLEM" : null,
  }));
}

function serverUsage(tick: number, tfMs: number, metric: string, base: number): Rec[] {
  return SERVERS.slice(0, 8).map((name, i) => ({
    ...series(tick, tfMs, metric, base + i * 3.5, 8, 2.5, 400 + i * 19),
    "dt.entity.host": `HOST-${(0xa364fd71d2 + i * 977).toString(16).toUpperCase()}`,
    Server: name,
  }));
}

export function mockRecords(key: QueryKey, tick: number, tfMs: number): Rec[] {
  switch (key) {
    case "terminalMap":
      return terminalMap(tick);
    case "kpis":
      return kpis(tick);
    case "snrTrend":
      return [series(tick, tfMs, "snr_cal", 12.4, 1.1, 0.35, 1)];
    case "cnoTrend":
      return [series(tick, tfMs, "up_cno_raw", 76.5, 1.8, 0.5, 2)];
    case "downstreamTrend":
      return [series(tick, tfMs, "downstream_kbps", 8400, 2100, 240, 3)];
    case "upstreamTrend":
      return [series(tick, tfMs, "upstream_kbps", 1850, 520, 70, 4)];
    case "alertsBySeverity":
      return alertsBySeverity(tick);
    case "offlineByEventLevel":
      return offlineByEventLevel(tick);
    case "terminalStatus":
      return terminalStatus(tick);
    case "chassisStatus":
      return chassisStatus(tick);
    case "chassisErrors":
      return chassisRows(tick);
    case "bladeErrors":
      return bladeErrors(tick);
    case "terminalEvents":
      return terminalEvents(tick);
    case "serverHealth":
      return serverHealth(tick);
    case "serverCpu":
      return serverUsage(tick, tfMs, "CPU usage", 28);
    case "serverMem":
      return serverUsage(tick, tfMs, "MEM usage", 52);
  }
}
