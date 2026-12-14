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

interface BladeState {
  blade: string;
  pp: string;
  state: string;
  reason: string;
  count: number;
}

const STATE_LABEL: Record<string, string> = { OK: "OK", WARNING: "Warning", ALARM: "Alarm", UNKNOWN: "Unknown" };
const STATE_RANK: Record<string, number> = { ALARM: 3, WARNING: 2, UNKNOWN: 1, OK: 0 };

/**
 * PP blade health (the notebook's blade error-log query): one cell per blade, grouped by
 * PP, coloured by its worst current state, with a summary and the blades that need attention.
 */
const BladeHealth = ({ records }: { records: Rec[] }) => {
  const { byPp, counts, attention } = useMemo(() => {
    const blades = new Map<string, BladeState>();
    for (const r of records) {
      const blade = str(r.blade_id, "?");
      const state = str(r.current_state, "UNKNOWN");
      const prev = blades.get(blade);
      if (!prev || (STATE_RANK[state] ?? 0) > (STATE_RANK[prev.state] ?? 0)) {
        blades.set(blade, { blade, pp: str(r.pp_id, "?"), state, reason: str(r.reason), count: getNum(r, "Count") });
      }
    }
    const pp = new Map<string, BladeState[]>();
    const c: Record<string, number> = {};
    for (const b of blades.values()) {
      c[b.state] = (c[b.state] ?? 0) + 1;
      pp.set(b.pp, [...(pp.get(b.pp) ?? []), b]);
    }
    const ordered = [...pp.entries()]
      .sort((x, y) => Number(x[0]) - Number(y[0]))
      .map(([k, v]) => [k, v.sort((x, y) => Number(x.blade) - Number(y.blade))] as const);
    const att = [...blades.values()]
      .filter((b) => b.state !== "OK")
      .sort((x, y) => (STATE_RANK[y.state] ?? 0) - (STATE_RANK[x.state] ?? 0) || y.count - x.count);
    return { byPp: ordered, counts: c, attention: att };
  }, [records]);

  if (!byPp.length) return <div className="sat-status">No blade data</div>;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="sat-blade-summary">
        <span>
          <b>{total}</b> blades
        </span>
        {["OK", "WARNING", "ALARM"].map((st) => (
          <span key={st}>
            <span className="dot" style={{ background: STATE_COLOR[st] }} /> {counts[st] ?? 0} {STATE_LABEL[st]}
          </span>
        ))}
      </div>
      <div className="sat-blade-grid">
        {byPp.map(([pp, blades]) => (
          <React.Fragment key={pp}>
            <span className="sat-blade-pp">PP {pp}</span>
            <div className="sat-blade-row">
              {blades.map((b) => (
                <div
                  key={b.blade}
                  className={`sat-blade ${b.state.toLowerCase()}`}
                  title={`Blade ${b.blade} (PP ${b.pp}): ${STATE_LABEL[b.state] ?? b.state}${b.reason ? `\n${b.reason}` : ""}`}
                >
                  {b.blade}
                </div>
              ))}
            </div>
          </React.Fragment>
        ))}
      </div>
      {attention.length > 0 && (
        <div>
          <div className="sat-status" style={{ marginBottom: 6 }}>
            Needs attention
          </div>
          <table className="sat-table">
            <tbody>
              {attention.slice(0, 5).map((b) => (
                <tr key={b.blade}>
                  <td style={{ width: 90 }}>
                    <span className="dot" style={{ background: STATE_COLOR[b.state], marginRight: 8 }} />
                    Blade {b.blade}
                  </td>
                  <td style={{ color: "var(--sat-dim)", whiteSpace: "normal" }}>{b.reason || STATE_LABEL[b.state]}</td>
                  <td style={{ textAlign: "right", color: "var(--sat-dim)" }}>×{b.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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
                  style={{ width: `${(v / total) * 100}%`, background: SEV_COLOR[s] ?? NEON.violet }}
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
          <h1 className="sat-title">Hub, chassis and PP blades</h1>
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

      <div className="sat-grid" style={{ gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)", marginTop: 12, alignItems: "start" }}>
        <Panel query="bladeErrors" title="PP blade health" right={<QueryStatus {...blades} />} accent={NEON.cyan}>
          <BladeHealth records={blades.records} />
        </Panel>
        <Panel query="terminalEvents" title="Terminal event stream" accent={NEON.magenta}>
          <EventTicker rows={8} />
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
