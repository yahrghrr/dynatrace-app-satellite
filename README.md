# Satellite Ops – Dynatrace AppEngine app

A mission-control style Dynatrace app for the NMS terminal hub PoC. It turns the
"NMS Terminal Hub Monitoring" dashboard and the "NMS" / "NMS Troubleshooting" notebooks
from the PoC backup bundle into a 3D experience:

- **Mission Control** – spinning dot-matrix globe (three.js) with every terminal plotted and
  coloured by health, the GEO satellite at 91.5°E with its footprint cone and animated
  beams to the Cyberjaya hub and to critical terminals, orbiting satellites, KPI tiles,
  alert / link-state donuts, a live event stream and trend charts with a naive forecast.
- **Terminals** – the globe zoomed onto Malaysia, switchable between Uplink C/N0, SNR,
  Tx power and CLPC, with a worst-12 leaderboard, gauges, a distribution histogram and a
  sortable table of all terminals.
- **Hub & Chassis** – chassis status, alerts by device and severity, offline terminals by
  event level, a PP-blade rack with blinking LEDs, and the chassis / blade error logs.
- **Infrastructure** – NMS server health honeycomb, database health, CPU and memory charts.

## Demo mode vs live mode

Every tile has a `</> DQL` toggle that shows the query behind it.

The **Demo mode** switch in the header (on by default, remembered per browser) decides where
the data comes from:

| Mode | Data |
| --- | --- |
| Demo | Synthetic records generated in the browser (`ui/app/data/mock.ts`), refreshed every 3.5 s. ~680 terminals around Malaysian towns, with a drifting rain-fade cell that degrades the link budget of terminals underneath it. |
| Live | The DQL from the bundle (`ui/app/data/queries.ts`) run through `useDql` with an absolute ISO timeframe from the 2h / 24h / 7d picker, rolled forward every 60 s. |

The mock generators return records with the same field names as the DQL results, so every
view has a single code path. Live mode needs the same data the original dashboard used:
the `custom.nrd_archive.*` / `custom.nrd_archive_prod.*` metrics from the NMS MySQL
extension, the `/lookups/terminate_coordinates` lookup table, and the `MSSCJY*` hosts.

Health thresholds (C/N0, SNR, Tx power, CLPC) are PoC heuristics in
`ui/app/data/transform.ts` and are easy to tune.

## Develop

```bash
npm install
npm run start   # dev server against the environment in app.config.json
npm run lint
npm run build
```

## Deploy

```bash
npm run deploy  # builds and deploys to environmentUrl in app.config.json
```

`dt-app deploy` signs in through the browser. For CI or a headless machine, set
`DT_APP_PLATFORM_TOKEN` (a platform token with `app-engine:apps:install`) or an OAuth client
via `DT_APP_OAUTH_CLIENT_ID` / `DT_APP_OAUTH_CLIENT_SECRET`.

The app id is `my.satellite.ops`; its scopes are listed in `app.config.json`.

## Install on another tenant

**Option A: deploy straight to it.** From a checkout of this repo:

```bash
npm ci
npx dt-app deploy --optimize --enable-code-splitting --environment-url https://<tenant-id>.apps.dynatrace.com
```

**Option B: build a package, then upload it.**

1. Build the bundle without deploying:

   ```bash
   npx dt-app deploy --dry-run --optimize --enable-code-splitting
   ```

   This writes `out/artifact.zip`. Zipping `dist/` by hand does not work, because the
   bundle also needs the app manifest.
2. Install the zip on the target tenant through the AppEngine Registry API, using a
   platform token with the `app-engine:apps:install` scope:

   ```bash
   curl -X POST "https://<tenant-id>.apps.dynatrace.com/platform/app-engine/registry/v1/apps" \
     -H "Authorization: Bearer $DT_PLATFORM_TOKEN" \
     -H "Content-Type: application/zip" \
     --data-binary @out/artifact.zip
   ```

   A `202 Accepted` means it is installing. It finishes within a few minutes, and you can
   check it with `GET .../registry/v1/apps/my.satellite.ops`.

For live mode on that tenant, it also needs the NMS metrics and the
`/lookups/terminate_coordinates` lookup table that the original dashboard used.
