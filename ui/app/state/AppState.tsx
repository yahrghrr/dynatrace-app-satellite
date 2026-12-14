import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export type Timeframe = "2h" | "24h" | "7d";

export const TIMEFRAMES: { value: Timeframe; label: string; start: string; ms: number }[] = [
  { value: "2h", label: "Last 2h", start: "now()-2h", ms: 2 * 3600e3 },
  { value: "24h", label: "Last 24h", start: "now()-24h", ms: 24 * 3600e3 },
  { value: "7d", label: "Last 7d", start: "now()-7d", ms: 7 * 24 * 3600e3 },
];

interface AppStateValue {
  demoMode: boolean;
  setDemoMode: (v: boolean) => void;
  timeframe: Timeframe;
  setTimeframe: (v: Timeframe) => void;
  /** Increments every few seconds in demo mode to animate the mock data. */
  tick: number;
}

const AppStateContext = createContext<AppStateValue | null>(null);

const DEMO_KEY = "satellite-ops.demoMode";
const TF_KEY = "satellite-ops.timeframe";
export const DEMO_TICK_MS = 3500;

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export const AppStateProvider = ({ children }: { children: React.ReactNode }) => {
  const [demoMode, setDemoModeState] = useState<boolean>(() => readStored(DEMO_KEY, true));
  const [timeframe, setTimeframeState] = useState<Timeframe>(() => readStored<Timeframe>(TF_KEY, "24h"));
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!demoMode) return;
    const id = window.setInterval(() => setTick((t) => t + 1), DEMO_TICK_MS);
    return () => window.clearInterval(id);
  }, [demoMode]);

  const value = useMemo<AppStateValue>(
    () => ({
      demoMode,
      setDemoMode: (v) => {
        setDemoModeState(v);
        try {
          window.localStorage.setItem(DEMO_KEY, JSON.stringify(v));
        } catch {
          /* storage unavailable */
        }
      },
      timeframe,
      setTimeframe: (v) => {
        setTimeframeState(v);
        try {
          window.localStorage.setItem(TF_KEY, JSON.stringify(v));
        } catch {
          /* storage unavailable */
        }
      },
      tick,
    }),
    [demoMode, timeframe, tick],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
};

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState must be used inside AppStateProvider");
  return ctx;
}
