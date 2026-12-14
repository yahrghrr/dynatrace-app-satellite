/* eslint-disable noSecrets/no-secrets -- DQL field names, not credentials */
/**
 * DQL used in LIVE mode.
 *
 * Every query here is taken from the "NMS Terminal Hub Monitoring" dashboard and the
 * "NMS" / "NMS Troubleshooting" notebooks in the backup bundle. Comments that were dead
 * code in the originals are removed, and a few queries get one extra `summarize` so the
 * app can render them as KPIs. The original tile each query comes from is noted above it.
 */

/** Lookup-joined terminal health (tiles 43/45/49, "Terminals Health Across Malaysia"). */
export const TERMINAL_MAP = `timeseries {
  up_cno_raw = avg(custom.nrd_archive.netmodem.up_cno_raw),
  tx_power_raw = avg(custom.nrd_archive.netmodem.tx_power_raw),
  snr_cal = avg(custom.nrd_archive.netmodem.snr_cal),
  power_adjustment_db = avg(custom.nrd_archive.netmodem.power_adjustment_db)
  },
  interval: 15m, from: -24h - 15m,
  union:true,
  by: { netmodem_id }
| fieldsAdd results = record(netmodem_id, up_cno_raw=arrayFirst(up_cno_raw), tx_power_raw=arrayFirst(tx_power_raw), snr_cal=arrayFirst(snr_cal), power_adjustment_db=arrayFirst(power_adjustment_db))
| fields results
| lookup [
  load "/lookups/terminate_coordinates"
  | fieldsAdd latitude = ( toDouble(LatDegrees) + toDouble(LatMinutes)/60 + toDouble(LatSeconds)/3600 ), longitude = ( toDouble(LongDegrees) + toDouble(LongMinutes)/60 + toDouble(LongSecond)/3600 )
  | fields NetModemId, latitude, longitude
], sourceField:results[netmodem_id], lookupField: NetModemId
| fields Transmission_ID=lookup.NetModemId, Latitude=lookup.latitude, Longitude=lookup.longitude, Uplink_C_N0_dB_Hz=results[up_cno_raw], Power_dB=results[tx_power_raw], SNR_Cal=results[snr_cal], CLPC_Adjustment_dB=results[power_adjustment_db]`;

/** Scalar KPIs (tiles 24, 25, 38, 41, 42 and 22 folded into one query). */
export const KPI_SCALARS = `timeseries {
  snr_cal = avg(custom.nrd_archive.netmodem.snr_cal, scalar:true),
  up_cno = max(custom.nrd_archive.netmodem.up_cno_raw, scalar:true),
  tx_power = max(custom.nrd_archive.netmodem.tx_power_raw, scalar:true),
  power_adjustment_db = max(custom.nrd_archive.netmodem.power_adjustment_db, scalar:true),
  downstream_kbps = avg(custom.nrd_archive.netmodem.downstream_kbps, scalar:true),
  upstream_kbps = avg(custom.nrd_archive.netmodem.upstream_kbps, scalar:true)
}`;

/** "Forecasted SNR trends for today" (tile 0). */
export const SNR_TREND = `timeseries {
  snr_cal = percentile(custom.nrd_archive.netmodem.snr_cal, 90, rollup:avg)
}`;

/** "Forecasted CN0 trends for today" (tile 23). */
export const CNO_TREND = `timeseries {
  up_cno_raw = percentile(custom.nrd_archive.netmodem.up_cno_raw, 90, rollup:avg)
}`;

/** "Forecasted Down-stream kbps" (tile 36). */
export const DOWNSTREAM_TREND = `timeseries {
  downstream_kbps = avg(custom.nrd_archive.netmodem.downstream_kbps)
}`;

/** "Forecasted Up-stream kbps" (tile 37). */
export const UPSTREAM_TREND = `timeseries {
  upstream_kbps = avg(custom.nrd_archive.netmodem.upstream_kbps)
}`;

/** "Alerts by error severity" (tile 6). */
export const ALERTS_BY_SEVERITY = `metrics
| filter startsWith(metric.key,"custom.nrd_archive_prod.")
| filterOut isNull(error_severity) OR error_severity == "EVTNone" OR error_severity=="EVTCleared"
| fieldsAdd device_type = substring(metric.key, from:24, to:stringLength(metric.key)-6)
| summarize { count() }, by: { device_type, error_severity }`;

/** "Terminals Offline by event level" (tile 14). */
export const OFFLINE_BY_EVENT_LEVEL = `metrics
| filter metric.key == "custom.nrd_archive_prod.netmodem.count"
| filter status!="UCP"
| summarize offline=count(), by: {event_level}`;

/** Terminal status split (NMS notebook), summarized to one row per status. */
export const TERMINAL_STATUS = `timeseries { netmodem = avg(custom.nrd_archive_prod.netmodem.count) }, by: { status, netmodem_id }
| summarize terminals = countDistinct(netmodem_id), by: { status }`;

/** "Chassis Status" (tile 32). */
export const CHASSIS_STATUS = `timeseries {
  chassis_count = sum(custom.nrd_archive_prod.chassis.count)
  },
  by: {current_state, reason}
| fields count = arraySum(chassis_count), current_state`;

/** "Error Logs" (tile 20). */
export const CHASSIS_ERRORS = `timeseries {
  chassis_count = max(custom.nrd_archive_prod.chassis.count)
  },
  by: { chassis_id, current_state, reason}
| fields chassis_id, count = arraySum(chassis_count), current_state, reason
| sort chassis_id asc`;

/** "Troubleshoot blade error logs" (NMS Troubleshooting notebook). */
export const BLADE_ERRORS = `metrics
| filter startsWith(metric.key, "custom") AND endsWith(metric.key,"count") AND isNotNull(error_severity)
| fieldsAdd device_type = substring(metric.key, from:24, to:stringLength(metric.key)-6)
| filter device_type != "netmodem"
| summarize Count=count(), by: {device_type, error_severity, current_state, pp_id, blade_id, chassis_id, reason}
| sort Count desc`;

/** "Backup" terminal event query (NMS Troubleshooting notebook), used for the event ticker. */
export const TERMINAL_EVENTS = `metrics
| filter startsWith(metric.key, "custom") AND endsWith(metric.key,"count") AND isNotNull(error_severity)
| fieldsAdd device_type = substring(metric.key, from:24, to:stringLength(metric.key)-6)
| filter device_type == "netmodem"
| summarize Count=count(), by: {device_type, error_severity, modem_sn, current_state, error_type, name, pp_id, blade_id, chassis_id, reason}
| sort Count desc
| limit 100`;

/** "Servers health" (tile 53). */
export const SERVER_HEALTH = `smartscapeNodes "HOST"
| lookup [
  fetch dt.davis.problems
  | filter event.status == "ACTIVE"
  | expand smartscape.affected_entity.ids
], sourceField:id, lookupField:smartscape.affected_entity.ids
| fieldsAdd health = if(isNotNull(lookup.smartscape.affected_entity.ids), "unhealthy", else: "healthy")
| fields health, id = toString(id), name, event.id = lookup.event.id, event.kind = lookup.event.kind`;

/** "Average CPU usage across all NMS Servers" (tile 56). */
export const SERVER_CPU = `timeseries \`CPU usage\` = avg(dt.host.cpu.usage), by: {dt.entity.host}
| fieldsAdd Server = entityName(dt.entity.host)
| filter startsWith(Server, "MSSCJY")`;

/** "Average Memory usage across all NMS Servers" (tile 57). */
export const SERVER_MEM = `timeseries \`MEM usage\` = avg(dt.host.memory.usage), by: {dt.entity.host}
| fieldsAdd Server = entityName(dt.entity.host)
| filter startsWith(Server, "MSSCJY")`;

export const QUERIES = {
  terminalMap: TERMINAL_MAP,
  kpis: KPI_SCALARS,
  snrTrend: SNR_TREND,
  cnoTrend: CNO_TREND,
  downstreamTrend: DOWNSTREAM_TREND,
  upstreamTrend: UPSTREAM_TREND,
  alertsBySeverity: ALERTS_BY_SEVERITY,
  offlineByEventLevel: OFFLINE_BY_EVENT_LEVEL,
  terminalStatus: TERMINAL_STATUS,
  chassisStatus: CHASSIS_STATUS,
  chassisErrors: CHASSIS_ERRORS,
  bladeErrors: BLADE_ERRORS,
  terminalEvents: TERMINAL_EVENTS,
  serverHealth: SERVER_HEALTH,
  serverCpu: SERVER_CPU,
  serverMem: SERVER_MEM,
} as const;

export type QueryKey = keyof typeof QUERIES;
