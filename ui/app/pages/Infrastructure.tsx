import React, { useMemo } from "react";
import { TimeseriesChart } from "@dynatrace/strato-components/charts";
import { useSatData, type Rec } from "../data/useSatData";
import { NEON, toTimeseries, str } from "../data/transform";
import { Panel, QueryStatus } from "../viz/Neon";

/** Host status list: one card per host, hosts with active problems first. */
const HostGrid = ({ records }: { records: Rec[] }) => {
  if (!records.length) return <div className="sat-status">No hosts</div>;
  const sorted = [...records].sort((x, y) => Number(x.health === "healthy") - Number(y.health === "healthy"));
  return (
    <div className="sat-host-grid">
      {sorted.map((r) => {
        const healthy = r.health === "healthy";
        const name = str(r.name ?? r.id);
        return (
          <div key={str(r.id)} className={`sat-host ${healthy ? "" : "bad"}`} title={str(r.id)}>
            <span className="dot" style={{ background: healthy ? NEON.green : NEON.red }} />
            <div style={{ minWidth: 0 }}>
              <div className="sat-host-name">{name}</div>
              <div className="sat-host-state">
                {healthy ? "Healthy" : `Active problem${r["event.id"] ? ` · ${str(r["event.id"])}` : ""}`}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const Infrastructure = () => {
  const hosts = useSatData("serverHealth");
  const cpu = useSatData("serverCpu");
  const mem = useSatData("serverMem");

  const cpuSeries = useMemo(() => toTimeseries(cpu.records, "CPU usage", "Server"), [cpu.records]);
  const memSeries = useMemo(() => toTimeseries(mem.records, "MEM usage", "Server"), [mem.records]);
  const unhealthy = hosts.records.filter((r) => r.health !== "healthy").length;
  // The original tile was the same query with `limit 2`; prefer hosts that look like databases.
  const dbHosts = useMemo(() => {
    const db = hosts.records.filter((r) => /(^|[-_.])DB([-_.]|\d|$)/i.test(str(r.name)));
    return db.length ? db : hosts.records.slice(0, 2);
  }, [hosts.records]);

  return (
    <div className="sat-page">
      <div className="sat-title-row">
        <div>
          <h1 className="sat-title">NMS Infrastructure</h1>
          <div className="sat-subtitle">
            {hosts.records.length} hosts · {unhealthy} with active problems
          </div>
        </div>
      </div>

      <div className="sat-grid" style={{ gridTemplateColumns: "minmax(0, 3fr) minmax(0, 1fr)", alignItems: "start" }}>
        <Panel query="serverHealth" title="Servers health" right={<QueryStatus {...hosts} />} accent={unhealthy ? NEON.red : NEON.green}>
          <HostGrid records={hosts.records} />
        </Panel>
        <Panel query="serverHealth" title="Database health" accent={NEON.violet}>
          <HostGrid records={dbHosts} />
        </Panel>
      </div>

      <div className="sat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", marginTop: 14 }}>
        <Panel query="serverCpu" title="Average CPU usage · NMS servers" right={<QueryStatus {...cpu} />} accent={NEON.cyan}>
          {cpuSeries.length ? (
            <TimeseriesChart data={cpuSeries} variant="line" height={260} gapPolicy="connect" />
          ) : (
            <div className="sat-status">No data</div>
          )}
        </Panel>
        <Panel query="serverMem" title="Average memory usage · NMS servers" right={<QueryStatus {...mem} />} accent={NEON.magenta}>
          {memSeries.length ? (
            <TimeseriesChart data={memSeries} variant="line" height={260} gapPolicy="connect" />
          ) : (
            <div className="sat-status">No data</div>
          )}
        </Panel>
      </div>
    </div>
  );
};
