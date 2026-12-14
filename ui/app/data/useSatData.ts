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


/**
 * One hook for every panel: in demo mode it returns generated records shaped exactly like
 * the DQL results; in live mode it runs the bundle's DQL through `useDql`.
 */
export function useSatData(key: QueryKey): SatData {
  const { demoMode, timeframe, tick, range } = useAppState();
  const tf = TIMEFRAMES.find((t) => t.value === timeframe) ?? TIMEFRAMES[1];

  // The query API wants absolute ISO timestamps here; DQL expressions such as
  // "now()-24h" are rejected with INVALID_TIMEFRAME. `range` rolls forward every
  // minute, which also drives the live refresh.
  const live = useDql(
    { query: QUERIES[key], defaultTimeframeStart: range.start, defaultTimeframeEnd: range.end },
    { enabled: !demoMode },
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
    error: live.error ? friendlyError(live.error.message) : null,
    demo: false,
  };
}

export const MISSING_LOOKUP_PREFIX = "Lookup table ";

/** Turns the query API's verbose error into one readable line. */
export function friendlyError(raw: string): string {
  const missingFile = /tabular file \\?"([^"\\]+)\\?" doesn't exist/i.exec(raw);
  if (missingFile) return `${MISSING_LOOKUP_PREFIX}${missingFile[1]} is not in this environment yet. Upload it to plot terminals.`;
  const msg = /errorMessage:\s*"([^"]+)"/.exec(raw);
  return msg ? msg[1] : raw.split(".")[0];
}
