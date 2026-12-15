import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Select, Switch } from "@dynatrace/strato-components/forms";

export type CycleDirection = "forward" | "reverse";

const INTERVALS = [10, 15, 30, 60] as const;
const KEY = "satellite-ops.autoCycle";

interface CycleSettings {
  enabled: boolean;
  direction: CycleDirection;
  seconds: number;
}

const DEFAULTS: CycleSettings = { enabled: false, direction: "forward", seconds: 15 };

function load(): CycleSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<CycleSettings>;
    return {
      enabled: parsed.enabled === true,
      direction: parsed.direction === "reverse" ? "reverse" : "forward",
      seconds: INTERVALS.includes(parsed.seconds as (typeof INTERVALS)[number]) ? Number(parsed.seconds) : DEFAULTS.seconds,
    };
  } catch {
    return DEFAULTS;
  }
}

/**
 * Header control that rotates through the app's tabs on a timer (kiosk / wall-screen use).
 * Navigating by hand restarts the countdown; settings persist in localStorage.
 */
export const AutoCycle = ({ routes }: { routes: readonly string[] }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [settings, setSettings] = useState<CycleSettings>(load);
  const [elapsed, setElapsed] = useState(0);

  const update = (patch: Partial<CycleSettings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
    setElapsed(0);
  };

  // Restart the countdown whenever the tab changes (by the timer or by hand).
  useEffect(() => setElapsed(0), [pathname]);

  useEffect(() => {
    if (!settings.enabled) return;
    const id = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => window.clearInterval(id);
  }, [settings.enabled]);

  useEffect(() => {
    if (!settings.enabled || elapsed < settings.seconds) return;
    const idx = Math.max(0, routes.indexOf(pathname));
    const step = settings.direction === "forward" ? 1 : -1;
    const next = routes[(idx + step + routes.length) % routes.length];
    setElapsed(0);
    void navigate(next);
  }, [elapsed, settings, routes, pathname, navigate]);

  const remaining = Math.max(0, settings.seconds - elapsed);

  return (
    <div className="sat-cycle">
      <Switch value={settings.enabled} onChange={(v) => update({ enabled: v })} name="auto-cycle">
        Auto-cycle
      </Switch>
      <Select
        aria-label="Cycle direction"
        value={settings.direction}
        onChange={(v) => {
          if (v) update({ direction: v });
        }}
      >
        <Select.Trigger width="content" />
        <Select.Content>
          <Select.Option value="forward">Forward →</Select.Option>
          <Select.Option value="reverse">← Reverse</Select.Option>
        </Select.Content>
      </Select>
      <Select
        aria-label="Cycle interval"
        value={settings.seconds}
        onChange={(v) => {
          if (v) update({ seconds: v });
        }}
      >
        <Select.Trigger width="content" />
        <Select.Content>
          {INTERVALS.map((s) => (
            <Select.Option key={s} value={s}>
              Every {s}s
            </Select.Option>
          ))}
        </Select.Content>
      </Select>
      {settings.enabled && (
        <span className="sat-cycle-count" title="Time until the next tab">
          <span className="sat-cycle-bar" style={{ width: `${(elapsed / settings.seconds) * 100}%` }} />
          <span className="sat-cycle-num">{remaining}s</span>
        </span>
      )}
    </div>
  );
};
