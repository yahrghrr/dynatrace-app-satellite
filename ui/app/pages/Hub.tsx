import React, { useMemo } from "react";
import { DataTable, type DataTableColumnDef } from "@dynatrace/strato-components/tables";
import { useSatData, type Rec } from "../data/useSatData";
import { getNum, NEON, str } from "../data/transform";
import { NeonDonut, Panel, QueryStatus } from "../viz/Neon";
import { EventTicker } from "../components/EventTicker";

const STATE_COLOR: Record<string, string> = {
  OK: NEON.green,
  WARNING: NEON.amber,
  ALARM: NEON.red,
  UNKNOWN: NEON.violet,
};
const LEVEL_COLOR: Record<string, string> = { WARN: NEON.amber, INFO: NEON.cyan, ERROR: NEON.red };
const SEV_COLOR: Record<string, string> = { EVTWarning: NEON.amber, EVTAlarm: NEON.red };

/** Blade LEDs grouped by PP — the notebook's blade error-log query as a rack view. */
const Rack = ({ records }: { records: Rec[] }) => {
  const byPp = useMemo(() => {
    const m = new Map<string, Map<string, string>>();
    const rank: Record<string, number> = { ALARM: 3, WARNING: 2, UNKNOWN: 1, OK: 0 };
    for (const r of records) {
      const pp = str(r.pp_id, "?");
      const blade = str(r.blade_id, "?");
      const state = str(r.current_state, "UNKNOWN");
      if (!m.has(pp)) m.set(pp, new Map());
      const blades = m.get(pp)!;
      const prev = blades.get(blade);
      if (!prev || (rank[state] ?? 0) > (rank[prev] ?? 0)) blades.set(blade, state);
    }
    return [...m.entries()].sort((a, b) => Number(a[0]) - Number(b[0]));
  }, [records]);

  if (!byPp.length) return <div className="sat-status">No blade data</div>;
  return (
    <div className="sat-rack">
      {byPp.map(([pp, blades]) => (
        <div key={pp} className="sat-rack-row">
          <span>PP-{pp.padStart(2, "0")}</span>
          <div className="sat-rack-slots">
            {[...blades.entries()]
              .sort((a, b) => Number(a[0]) - Number(b[0]))
              .map(([blade, state]) => (
                <div
                  key={blade}
                  className={`sat-led ${state === "ALARM" ? "blink" : ""}`}
                  title={`Blade ${blade}: ${state}`}
                  style={{ "--led": STATE_COLOR[state] ?? NEON.violet } as React.CSSProperties}
                >
                  <span style={{ position: "absolute", left: 4, top: 3, fontSize: 9, color: NEON.dim }}>{blade}</span>
                </div>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
};

const StackedBars = ({ records }: { records: Rec[] }) => {
  const groups = useMemo(() => {
    const m = new Map<string, Record<string, number>>();
    for (const r of records) {
      const d = str(r.device_type);
      const s = str(r.error_severity);
      const cur = m.get(d) ?? {};
      cur[s] = (cur[s] ?? 0) + getNum(r, "count()");
      m.set(d, cur);
    }
    return [...m.entries()];
  }, [records]);
  const max = Math.max(1, ...groups.map(([, v]) => Object.values(v).reduce((a, b) => a + b, 0)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {groups.map(([device, sev]) => {
        const total = Object.values(sev).reduce((a, b) => a + b, 0);
        return (
          <div key={device}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
              <span>{device}</span>
              <span style={{ fontFamily: "var(--sat-mono)" }}>{total}</span>
            </div>
            <div style={{ display: "flex", height: 12, borderRadius: 6, overflow: "hidden", background: "rgba(255,255,255,0.05)", width: `${(total / max) * 100}%`, minWidth: 30, transition: "width 0.8s" }}>
              {Object.entries(sev).map(([s, v]) => (
                <div
                  key={s}
                  title={`${s}: ${v}`}
                  style={{ width: `${(v / total) * 100}%`, background: SEV_COLOR[s] ?? NEON.violet, boxShadow: `0 0 10px ${SEV_COLOR[s] ?? NEON.violet}` }}
                />
              ))}
            </div>
          </div>
        );
      })}
      <div style={{ display: "flex", gap: 14, fontSize: 11, color: NEON.dim }}>
        {Object.entries(SEV_COLOR).map(([s, c]) => (
          <span key={s} style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <span className="dot" style={{ background: c, color: c }} />
            {s.replace("EVT", "")}
          </span>
        ))}
      </div>
    </div>
  );
};

export const Hub = () => {
  const chassisStatus = useSatData("chassisStatus");
  const chassisErrors = useSatData("chassisErrors");
  const alerts = useSatData("alertsBySeverity");
  const offline = useSatData("offlineByEventLevel");
  const blades = useSatData("bladeErrors");

  const chassisSlices = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of chassisStatus.records) {
      const s = str(r.current_state);
      m[s] = (m[s] ?? 0) + getNum(r, "count");
    }
    return Object.entries(m).map(([label, value]) => ({ label, value, color: STATE_COLOR[label] ?? NEON.violet }));
  }, [chassisStatus.records]);

  const offlineSlices = useMemo(
    () =>
      offline.records.map((r) => ({
        label: str(r.event_level, "n/a"),
        value: getNum(r, "offline"),
        color: LEVEL_COLOR[str(r.event_level)] ?? NEON.violet,
      })),
    [offline.records],
  );

  const errorColumns = useMemo<DataTableColumnDef<Rec>[]>(
    () => [
      { id: "chassis_id", header: "Chassis", accessor: (r) => str(r.chassis_id, "") },
      { id: "count", header: "Count", accessor: (r) => getNum(r, "count"), columnType: "number" },
      { id: "current_state", header: "State", accessor: (r) => str(r.current_state, "") },
      { id: "reason", header: "Reason", accessor: (r) => str(r.reason, "") },
    ],
    [],
  );

  const bladeColumns = useMemo<DataTableColumnDef<Rec>[]>(
    () => [
      { id: "device_type", header: "Device", accessor: (r) => str(r.device_type, "") },
      { id: "error_severity", header: "Severity", accessor: (r) => str(r.error_severity, "") },
      { id: "current_state", header: "State", accessor: (r) => str(r.current_state, "") },
      { id: "pp_id", header: "PP", accessor: (r) => str(r.pp_id, "") },
      { id: "blade_id", header: "Blade", accessor: (r) => str(r.blade_id, "") },
      { id: "chassis_id", header: "Chassis", accessor: (r) => str(r.chassis_id, "") },
      { id: "reason", header: "Reason", accessor: (r) => str(r.reason, "") },
      { id: "Count", header: "Count", accessor: (r) => getNum(r, "Count"), columnType: "number" },
    ],
    [],
  );

  return (
    <div className="sat-page">
      <div className="sat-title-row">
        <div>
          <h1 className="sat-title">Hub · Chassis · PP Blades</h1>
          <div className="sat-subtitle">Alerts and errors for the teleport equipment</div>
        </div>
      </div>

      <div className="sat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <Panel query="chassisStatus" title="Chassis status" right={<QueryStatus {...chassisStatus} />} accent={NEON.green}>
          <NeonDonut slices={chassisSlices} centerLabel="chassis events" />
        </Panel>
        <Panel query="alertsBySeverity" title="Alerts by device & severity" right={<QueryStatus {...alerts} />} accent={NEON.amber}>
          <StackedBars records={alerts.records} />
        </Panel>
        <Panel query="offlineByEventLevel" title="Terminals offline by event level" right={<QueryStatus {...offline} />} accent={NEON.red}>
          <NeonDonut slices={offlineSlices} centerLabel="offline" />
        </Panel>
      </div>

      <div className="sat-grid" style={{ gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)", marginTop: 14 }}>
        <Panel query="bladeErrors" title="PP blade rack" right={<QueryStatus {...blades} />} accent={NEON.cyan}>
          <Rack records={blades.records} />
        </Panel>
        <Panel query="terminalEvents" title="Terminal event stream" accent={NEON.magenta}>
          <EventTicker rows={12} />
        </Panel>
      </div>

      <div className="sat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", marginTop: 14 }}>
        <Panel query="chassisErrors" title="Chassis error logs" right={<QueryStatus {...chassisErrors} />} accent={NEON.red}>
          <DataTable data={chassisErrors.records} columns={errorColumns} sortable fullWidth variant={{ rowDensity: "condensed" }}>
            <DataTable.Pagination defaultPageSize={10} />
          </DataTable>
        </Panel>
        <Panel query="bladeErrors" title="Blade error logs" right={<QueryStatus {...blades} />} accent={NEON.amber}>
          <DataTable data={blades.records} columns={bladeColumns} sortable fullWidth variant={{ rowDensity: "condensed" }}>
            <DataTable.Pagination defaultPageSize={10} />
          </DataTable>
        </Panel>
      </div>
    </div>
  );
};
