import React, { useMemo, useState } from "react";
import { Globe } from "../globe/Globe";
import type { Focus } from "../globe/GlobeScene";
import { useSatData } from "../data/useSatData";
import { fmt, getNum, HEALTH_COLOR, healthOf, METRICS, NEON, seriesValues, toTerminals, type MetricKey, str } from "../data/transform";
import { Chips, Clock, Kpi, NeonDonut, Panel, QueryStatus, TrendChart } from "../viz/Neon";
import { EventTicker } from "../components/EventTicker";
import { useAppState } from "../state/AppState";

export const METRIC_OPTIONS = (Object.keys(METRICS) as MetricKey[]).map((k) => ({ value: k, label: METRICS[k].short }));

const SEVERITY_COLOR: Record<string, string> = {
  EVTAlarm: NEON.red,
  EVTWarning: NEON.amber,
  EVTCleared: NEON.green,
};

const STATUS_COLOR: Record<string, string> = { UCP: NEON.green, ACQ: NEON.amber, LL_: NEON.red };
const STATUS_LABEL: Record<string, string> = { UCP: "In network (UCP)", ACQ: "Acquiring (ACQ)", LL_: "Lost lock (LL_)" };

export const Overview = () => {
  const { demoMode } = useAppState();
  const [metric, setMetric] = useState<MetricKey>("cno");
  const [focus, setFocus] = useState<Focus>("world");

  const map = useSatData("terminalMap");
  const kpis = useSatData("kpis");
  const alerts = useSatData("alertsBySeverity");
  const status = useSatData("terminalStatus");
  const snr = useSatData("snrTrend");
  const cno = useSatData("cnoTrend");
  const down = useSatData("downstreamTrend");
  const up = useSatData("upstreamTrend");

  const terminals = useMemo(() => toTerminals(map.records), [map.records]);
  const counts = useMemo(() => {
    const c = { ok: 0, warn: 0, crit: 0 };
    for (const t of terminals) c[healthOf(t, metric)]++;
    return c;
  }, [terminals, metric]);

  const k = kpis.records[0];
  const alertSlices = useMemo(() => {
    const bySev: Record<string, number> = {};
    for (const r of alerts.records) {
      const s = str(r.error_severity);
      bySev[s] = (bySev[s] ?? 0) + getNum(r, "count()");
    }
    return Object.entries(bySev).map(([label, value]) => ({
      label: label.replace("EVT", ""),
      value,
      color: SEVERITY_COLOR[label] ?? NEON.violet,
    }));
  }, [alerts.records]);

  const statusSlices = useMemo(
    () =>
      status.records.map((r) => ({
        label: STATUS_LABEL[str(r.status)] ?? str(r.status),
        value: getNum(r, "terminals"),
        color: STATUS_COLOR[str(r.status)] ?? NEON.violet,
      })),
    [status.records],
  );

  const snrValues = seriesValues(snr.records, "snr_cal");
  const cnoValues = seriesValues(cno.records, "up_cno_raw");
  const downValues = seriesValues(down.records, "downstream_kbps");
  const upValues = seriesValues(up.records, "upstream_kbps");

  return (
    <div className="sat-page">
      <div className="sat-title-row">
        <div>
          <h1 className="sat-title">NMS Terminal Hub · Mission Control</h1>
          <div className="sat-subtitle">
            {demoMode ? "Simulated constellation feed" : "Live from Grail"} · {terminals.length} terminals tracked
          </div>
        </div>
        <Clock />
      </div>

      <div className="sat-grid" style={{ gridTemplateColumns: "minmax(200px, 240px) minmax(0, 1fr) minmax(260px, 330px)" }}>
        {/* Left: KPIs */}
        <div className="sat-grid" style={{ alignContent: "start" }}>
          <Kpi label="Avg SNR" query="kpis" value={getNum(k, "snr_cal")} unit="dB" accent={NEON.cyan} spark={snrValues} />
          <Kpi label="Peak uplink C/N0" query="kpis" value={getNum(k, "up_cno")} unit="dB-Hz" accent={NEON.violet} spark={cnoValues} />
          <Kpi label="Peak Tx power" query="kpis" value={getNum(k, "tx_power")} unit="dBm" accent={NEON.magenta} />
          <Kpi label="Peak CLPC adjustment" query="kpis" value={getNum(k, "power_adjustment_db")} unit="dB" accent={NEON.amber} />
          <Kpi label="Avg downstream" query="kpis" value={getNum(k, "downstream_kbps")} unit="kbps" digits={0} accent={NEON.green} spark={downValues} />
          <Kpi label="Avg upstream" query="kpis" value={getNum(k, "upstream_kbps")} unit="kbps" digits={0} accent={NEON.blue} spark={upValues} />
          <QueryStatus isLoading={kpis.isLoading} error={kpis.error} demo={kpis.demo} />
        </div>

        {/* Center: globe */}
        <Globe terminals={terminals} metric={metric} focus={focus} height={640} query="terminalMap">
          <div className="sat-globe-overlay" style={{ top: 18, left: 22 }}>
            <div style={{ fontSize: 11, letterSpacing: "0.2em", color: NEON.dim }}>TERMINAL HEALTH · {METRICS[metric].label.toUpperCase()}</div>
            <div style={{ display: "flex", gap: 18, marginTop: 8 }}>
              {(["ok", "warn", "crit"] as const).map((h) => (
                <div key={h}>
                  <div style={{ fontSize: 26, fontWeight: 700, color: HEALTH_COLOR[h], textShadow: `0 0 14px ${HEALTH_COLOR[h]}` }}>
                    {counts[h]}
                  </div>
                  <div style={{ fontSize: 10, color: NEON.dim, letterSpacing: "0.15em" }}>
                    {h === "ok" ? "NOMINAL" : h === "warn" ? "DEGRADED" : "CRITICAL"}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="sat-globe-overlay" style={{ top: 18, right: 22, display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
            <Chips options={METRIC_OPTIONS} value={metric} onChange={setMetric} />
            <Chips<Focus>
              options={[
                { value: "world", label: "🌐 Orbit" },
                { value: "malaysia", label: "◎ Focus Malaysia" },
              ]}
              value={focus}
              onChange={setFocus}
            />
          </div>
          <div className="sat-globe-overlay" style={{ bottom: 18, left: 22, right: 22, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <QueryStatus isLoading={map.isLoading} error={map.error} demo={map.demo} />
            <span style={{ fontSize: 10, color: NEON.dim, letterSpacing: "0.12em", marginRight: 70 }}>DRAG TO ROTATE · SCROLL TO ZOOM · HOVER A TERMINAL</span>
          </div>
        </Globe>

        {/* Right: alerts + status + events */}
        <div className="sat-grid" style={{ alignContent: "start" }}>
          <Panel query="alertsBySeverity" title="Alerts by severity" right={<QueryStatus {...alerts} />} accent={NEON.red}>
            <NeonDonut slices={alertSlices} centerLabel="active alerts" size={150} />
          </Panel>
          <Panel query="terminalStatus" title="Terminal link state" right={<QueryStatus {...status} />} accent={NEON.green}>
            <NeonDonut slices={statusSlices} centerLabel="terminals" size={150} />
          </Panel>
          <Panel query="terminalEvents" title="Event stream" accent={NEON.magenta} style={{ minHeight: 250 }}>
            <EventTicker rows={6} />
          </Panel>
        </div>
      </div>

      <div className="sat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", marginTop: 14 }}>
        <Panel query="snrTrend" title="SNR p90" right={<span className="sat-status">{fmt(snrValues.at(-1) ?? NaN, 2)} dB</span>} accent={NEON.cyan}>
          <TrendChart values={snrValues} color={NEON.cyan} unit="dB" />
        </Panel>
        <Panel query="cnoTrend" title="Uplink C/N0 p90" right={<span className="sat-status">{fmt(cnoValues.at(-1) ?? NaN, 1)} dB-Hz</span>} accent={NEON.violet}>
          <TrendChart values={cnoValues} color={NEON.violet} unit="dB-Hz" />
        </Panel>
        <Panel query="downstreamTrend" title="Downstream" right={<span className="sat-status">{fmt(downValues.at(-1) ?? NaN, 0)} kbps</span>} accent={NEON.green}>
          <TrendChart values={downValues} color={NEON.green} unit="kbps" />
        </Panel>
        <Panel query="upstreamTrend" title="Upstream" right={<span className="sat-status">{fmt(upValues.at(-1) ?? NaN, 0)} kbps</span>} accent={NEON.blue}>
          <TrendChart values={upValues} color={NEON.blue} unit="kbps" />
        </Panel>
      </div>
    </div>
  );
};
