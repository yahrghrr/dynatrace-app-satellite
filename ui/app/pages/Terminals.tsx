import React, { useMemo, useState } from "react";
import { DataTable, type DataTableColumnDef } from "@dynatrace/strato-components/tables";
import { Globe } from "../globe/Globe";
import { useSatData } from "../data/useSatData";
import {
  fmt,
  getNum,
  HEALTH_COLOR,
  healthOf,
  METRICS,
  NEON,
  toTerminals,
  type MetricKey,
  type TerminalPoint,
} from "../data/transform";
import { Chips, Kpi, Panel, QueryStatus, RadialGauge } from "../viz/Neon";
import { METRIC_OPTIONS } from "./Overview";

const BINS = 24;

const Histogram = ({ terminals, metric }: { terminals: TerminalPoint[]; metric: MetricKey }) => {
  const values = terminals.map((t) => t[metric]).filter(Number.isFinite);
  if (!values.length) return <div className="sat-status">No data</div>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const bins = new Array<number>(BINS).fill(0);
  for (const v of values) bins[Math.min(BINS - 1, Math.floor(((v - min) / span) * BINS))]++;
  const peak = Math.max(...bins);
  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 140 }}>
        {bins.map((b, i) => {
          const mid = min + ((i + 0.5) / BINS) * span;
          const color = HEALTH_COLOR[METRICS[metric].health(mid)];
          return (
            <div
              key={i}
              title={`${fmt(min + (i / BINS) * span, 1)} – ${fmt(min + ((i + 1) / BINS) * span, 1)} ${METRICS[metric].unit}: ${b}`}
              style={{
                flex: 1,
                height: `${(b / peak) * 100}%`,
                minHeight: b ? 2 : 0,
                background: `linear-gradient(180deg, ${color}, ${color}33)`,
                boxShadow: `0 0 10px ${color}66`,
                borderRadius: "3px 3px 0 0",
                transition: "height 0.8s cubic-bezier(.2,.8,.2,1)",
              }}
            />
          );
        })}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--sat-mono)", fontSize: 10, color: NEON.dim, marginTop: 4 }}>
        <span>{fmt(min, 1)}</span>
        <span>{METRICS[metric].unit}</span>
        <span>{fmt(max, 1)}</span>
      </div>
    </div>
  );
};

export const Terminals = () => {
  const [metric, setMetric] = useState<MetricKey>("cno");
  const map = useSatData("terminalMap");
  const kpis = useSatData("kpis");
  const terminals = useMemo(() => toTerminals(map.records), [map.records]);
  const def = METRICS[metric];

  const worst = useMemo(
    () =>
      terminals
        .filter((t) => Number.isFinite(t[metric]))
        .sort((a, b) => (def.higherIsBetter ? a[metric] - b[metric] : b[metric] - a[metric]))
        .slice(0, 12),
    [terminals, metric, def.higherIsBetter],
  );
  const extent = useMemo(() => {
    const v = terminals.map((t) => t[metric]).filter(Number.isFinite);
    return { min: Math.min(...v), max: Math.max(...v) };
  }, [terminals, metric]);

  const avg = (k: MetricKey) => {
    const v = terminals.map((t) => t[k]).filter(Number.isFinite);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
  };

  const columns = useMemo<DataTableColumnDef<TerminalPoint>[]>(
    () => [
      { id: "id", header: "Transmission ID", accessor: "id" },
      { id: "lat", header: "Latitude", accessor: (r) => Number(r.lat.toFixed(4)), columnType: "number", formatter: { minimumFractionDigits: 2, maximumFractionDigits: 4, maximumSignificantDigits: 8 } },
      { id: "lon", header: "Longitude", accessor: (r) => Number(r.lon.toFixed(4)), columnType: "number", formatter: { minimumFractionDigits: 2, maximumFractionDigits: 4, maximumSignificantDigits: 8 } },
      { id: "cno", header: "Uplink C/N0 (dB-Hz)", accessor: (r) => Number(r.cno.toFixed(2)), columnType: "number", formatter: { minimumFractionDigits: 2, maximumFractionDigits: 4, maximumSignificantDigits: 8 } },
      { id: "tx", header: "Tx Power (dBm)", accessor: (r) => Number(r.tx.toFixed(1)), columnType: "number", formatter: { minimumFractionDigits: 2, maximumFractionDigits: 4, maximumSignificantDigits: 8 } },
      { id: "snr", header: "SNR (dB)", accessor: (r) => Number(r.snr.toFixed(2)), columnType: "number", formatter: { minimumFractionDigits: 2, maximumFractionDigits: 4, maximumSignificantDigits: 8 } },
      { id: "clpc", header: "CLPC (dB)", accessor: (r) => Number(r.clpc.toFixed(2)), columnType: "number", formatter: { minimumFractionDigits: 2, maximumFractionDigits: 4, maximumSignificantDigits: 8 } },
    ],
    [],
  );

  return (
    <div className="sat-page">
      <div className="sat-title-row">
        <div>
          <h1 className="sat-title">Terminals Health Across Malaysia</h1>
          <div className="sat-subtitle">{def.label} · {terminals.length} terminals</div>
        </div>
        <Chips options={METRIC_OPTIONS} value={metric} onChange={setMetric} />
      </div>

      <div className="sat-grid" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(300px, 380px)" }}>
        <Globe terminals={terminals} metric={metric} focus="malaysia" height={560} query="terminalMap">
          <div className="sat-globe-overlay" style={{ bottom: 18, left: 22 }}>
            <div style={{ display: "flex", gap: 14, fontSize: 11, color: NEON.dim }}>
              {(["ok", "warn", "crit"] as const).map((h) => (
                <span key={h} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span className="dot" style={{ background: HEALTH_COLOR[h], color: HEALTH_COLOR[h] }} />
                  {h === "ok" ? "Nominal" : h === "warn" ? "Degraded" : "Critical"}
                </span>
              ))}
              <QueryStatus {...map} />
            </div>
          </div>
        </Globe>

        <Panel query="terminalMap" title={`Worst 12 · ${def.short}`} accent={NEON.red}>
          <table className="sat-table">
            <thead>
              <tr>
                <th>Terminal</th>
                <th style={{ width: "50%" }}>{def.unit}</th>
                <th style={{ textAlign: "right" }}>Value</th>
              </tr>
            </thead>
            <tbody>
              {worst.map((t) => {
                const color = HEALTH_COLOR[healthOf(t, metric)];
                const frac = (t[metric] - extent.min) / (extent.max - extent.min || 1);
                return (
                  <tr key={t.id}>
                    <td>
                      <span className="dot" style={{ background: color, color, marginRight: 8 }} />
                      {t.id}
                    </td>
                    <td>
                      <div className="sat-bar-track">
                        <div className="sat-bar-fill" style={{ width: `${Math.max(3, frac * 100)}%`, background: color, boxShadow: `0 0 8px ${color}` }} />
                      </div>
                    </td>
                    <td style={{ textAlign: "right", color }}>{fmt(t[metric], 1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      </div>

      <div className="sat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", marginTop: 14 }}>
        <Panel query="kpis" title="Tx power (peak)" right={<QueryStatus {...kpis} />} accent={NEON.magenta}>
          <RadialGauge value={getNum(kpis.records[0], "tx_power")} min={-40} max={0} label="Tx power" unit="dBm" color={NEON.magenta} />
        </Panel>
        <Panel query="kpis" title="Closed loop power control" accent={NEON.amber}>
          <RadialGauge value={getNum(kpis.records[0], "power_adjustment_db")} min={0} max={8} label="CLPC adjust" unit="dB" color={NEON.amber} />
        </Panel>
        <div className="sat-grid">
          <Kpi query="terminalMap" label="Avg uplink C/N0 (all terminals)" value={avg("cno")} unit="dB-Hz" accent={NEON.violet} />
          <Kpi query="terminalMap" label="Avg SNR (all terminals)" value={avg("snr")} unit="dB" accent={NEON.cyan} />
        </div>
        <Panel query="terminalMap" title={`Distribution · ${def.label}`} accent={NEON.cyan}>
          <Histogram terminals={terminals} metric={metric} />
        </Panel>
      </div>

      <div style={{ marginTop: 14 }}>
        <Panel query="terminalMap" title="All terminals" right={<QueryStatus {...map} />} accent={NEON.blue}>
          <DataTable data={terminals} columns={columns} sortable fullWidth variant={{ rowDensity: "condensed" }}>
            <DataTable.Pagination defaultPageSize={15} />
          </DataTable>
        </Panel>
      </div>
    </div>
  );
};
