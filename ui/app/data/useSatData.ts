import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";
import { QUERIES, type QueryKey } from "./queries";
import { mockRecords } from "./mock";
import { TIMEFRAMES, useAppState } from "../state/AppState";

export type Rec = Record<string, unknown>;

export interface SatData {
  records: Rec[];
  isLoading: boolean;
  error: string | null;
  demo: boolean;
}

const LIVE_REFRESH_MS = 60_000;

/**
 * One hook for every panel: in demo mode it returns generated records shaped exactly like
 * the DQL results; in live mode it runs the bundle's DQL through `useDql`.
 */
export function useSatData(key: QueryKey): SatData {
  const { demoMode, timeframe, tick } = useAppState();
  const tf = TIMEFRAMES.find((t) => t.value === timeframe) ?? TIMEFRAMES[1];

  const live = useDql(
    { query: QUERIES[key], defaultTimeframeStart: tf.start, defaultTimeframeEnd: "now()" },
    { enabled: !demoMode, refetchInterval: LIVE_REFRESH_MS },
  );

  const mock = useMemo(
    () => (demoMode ? mockRecords(key, tick, tf.ms) : []),
    [demoMode, key, tick, tf.ms],
  );

  if (demoMode) {
    return { records: mock, isLoading: false, error: null, demo: true };
  }
  return {
    records: (live.data?.records ?? []).filter((r) => r !== null),
    isLoading: live.isLoading,
    error: live.error ? live.error.message : null,
    demo: false,
  };
}
