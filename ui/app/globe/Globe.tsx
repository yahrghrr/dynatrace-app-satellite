import React, { useEffect, useRef, useState } from "react";
import { GlobeScene, type Focus, type HoverInfo } from "./GlobeScene";
import type { QueryKey } from "../data/queries";
import { DqlToggle, DqlView } from "../viz/Neon";
import { fmt, HEALTH_COLOR, healthOf, METRICS, type MetricKey, type TerminalPoint } from "../data/transform";

interface GlobeProps {
  terminals: TerminalPoint[];
  metric: MetricKey;
  focus: Focus;
  height: number | string;
  children?: React.ReactNode;
  /** Query behind the globe; adds a DQL toggle in the bottom-right corner. */
  query?: QueryKey;
}

export const Globe = ({ terminals, metric, focus, height, children, query }: GlobeProps) => {
  const [showDql, setShowDql] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GlobeScene | null>(null);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    try {
      sceneRef.current = new GlobeScene(ref.current, setHover);
    } catch {
      setWebglError(true);
    }
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setData(terminals, metric);
  }, [terminals, metric]);

  useEffect(() => {
    sceneRef.current?.setFocus(focus);
  }, [focus]);

  const t = hover?.terminal;
  return (
    <div className="sat-globe" style={{ height }}>
      <div ref={ref} style={{ position: "absolute", inset: 0 }} />
      <div className="sat-globe-hud" aria-hidden>
        <span className="corner tl" />
        <span className="corner tr" />
        <span className="corner bl" />
        <span className="corner br" />
        <div className="scanline" />
      </div>
      {webglError && <div className="sat-globe-error">WebGL is not available in this browser.</div>}
      {children}
      {query && (
        <>
          {showDql && (
            <div className="sat-dql-overlay">
              <DqlView queries={[query]} />
            </div>
          )}
          <div className="sat-globe-overlay" style={{ bottom: 16, right: 22, zIndex: 5 }}>
            <DqlToggle open={showDql} onToggle={() => setShowDql((v) => !v)} />
          </div>
        </>
      )}
      {t && hover && (
        <div className="sat-tooltip" style={{ transform: `translate(${hover.x + 16}px, ${hover.y + 16}px)` }}>
          <div className="sat-tooltip-title">
            <span className="dot" style={{ background: HEALTH_COLOR[healthOf(t, metric)] }} />
            Terminal {t.id}
          </div>
          <div className="sat-tooltip-sub">
            {fmt(t.lat, 3)}°, {fmt(t.lon, 3)}°
          </div>
          {(Object.keys(METRICS) as MetricKey[]).map((k) => (
            <div key={k} className={`sat-tooltip-row ${k === metric ? "active" : ""}`}>
              <span>{METRICS[k].short}</span>
              <span style={{ color: HEALTH_COLOR[healthOf(t, k)] }}>
                {fmt(t[k], 1)} <small>{METRICS[k].unit}</small>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
