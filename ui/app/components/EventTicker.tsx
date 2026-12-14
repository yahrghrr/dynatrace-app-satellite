import React from "react";
import { useSatData } from "../data/useSatData";
import { NEON, str } from "../data/transform";
import { useAppState } from "../state/AppState";
import { QueryStatus } from "../viz/Neon";

const SEV_COLOR: Record<string, string> = { EVTAlarm: NEON.red, EVTWarning: NEON.amber, EVTCleared: NEON.green };

/** Scrolling feed of terminal events (the notebook's terminal error-log query). */
export const EventTicker = ({ rows = 8 }: { rows?: number }) => {
  const events = useSatData("terminalEvents");
  const { tick } = useAppState();
  const recs = events.records;
  if (!recs.length) return <QueryStatus {...events} />;
  const offset = (tick * 2) % recs.length;
  const visible = Array.from({ length: Math.min(rows, recs.length) }, (_, i) => recs[(offset + i) % recs.length]);
  return (
    <div className="sat-ticker">
      {visible.map((r, i) => {
        const color = SEV_COLOR[str(r.error_severity)] ?? NEON.cyan;
        const msg = r.reason ? str(r.reason) : `Modem ${str(r.modem_sn)} · error type ${str(r.error_type)}`;
        return (
          <div
            key={`${tick}-${i}`}
            className="sat-ticker-row"
            style={{ "--row": color, animationDelay: `${i * 60}ms` } as React.CSSProperties}
          >
            <span className="dot" style={{ background: color, color }} />
            <span className="msg" title={msg}>
              {msg}
            </span>
            <span className="meta">
              ×{str(r.Count)} · CH{str(r.chassis_id, "-")}
            </span>
          </div>
        );
      })}
    </div>
  );
};
