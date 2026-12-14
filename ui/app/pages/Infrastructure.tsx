import React, { useMemo } from "react";
import { TimeseriesChart } from "@dynatrace/strato-components/charts";
import { useSatData, type Rec } from "../data/useSatData";
import { NEON, toTimeseries, str } from "../data/transform";
import { Panel, QueryStatus } from "../viz/Neon";

const HexGrid = ({ records, perRow = 6 }: { records: Rec[]; perRow?: number }) => {
  const rows: Rec[][] = [];
  for (let i = 0; i < records.length; i += perRow) rows.push(records.slice(i, i + perRow));
  if (!records.length) return <div className="sat-status">No hosts</div>;
  return (
    <div className="sat-hex-wrap">
      {rows.map((row, ri) => (
        <div key={ri} className={`sat-hex-row ${ri % 2 ? "offset" : ""}`}>
          {row.map((r) => {
            const healthy = r.health === "healthy";
            const color = healthy ? NEON.green : NEON.red;
            const name = String(r.name ?? r.id);
            return (
              <div
                key={str(r.id)}
                className="sat-hex"
                title={`${name}\n${healthy ? "healthy" : `unhealthy · ${str(r["event.id"], "")}`}`}
                style={{
                  background: `radial-gradient(circle at 50% 35%, ${color}, ${color}55 70%)`,
                  filter: `drop-shadow(0 0 8px ${color})`,
                  animation: healthy ? undefined : "sat-throb 1.4s ease-in-out infinite",
                }}
              >
                {name.replace(/^MSSCJY-SV-/, "")}
              </div>
            );
          })}
        </div>
      ))}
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
  const dbHosts = hosts.records.slice(0, 2);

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

      <div className="sat-grid" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)" }}>
        <Panel query="serverHealth" title="Servers health" right={<QueryStatus {...hosts} />} accent={unhealthy ? NEON.red : NEON.green}>
          <HexGrid records={hosts.records} perRow={7} />
        </Panel>
        <Panel query="serverHealth" title="Database health" accent={NEON.violet}>
          <HexGrid records={dbHosts} perRow={2} />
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
