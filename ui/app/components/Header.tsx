import React from "react";
import { Link, useLocation } from "react-router-dom";
import { AppHeader } from "@dynatrace/strato-components/layouts";
import { Switch } from "@dynatrace/strato-components/forms";
import { TIMEFRAMES, useAppState, type Timeframe } from "../state/AppState";
import { Chips } from "../viz/Neon";
import { AutoCycle } from "./AutoCycle";

const NAV = [
  { to: "/", label: "Mission Control" },
  { to: "/terminals", label: "Terminals" },
  { to: "/hub", label: "Hub & Chassis" },
  { to: "/infrastructure", label: "Infrastructure" },
];

const ROUTES = NAV.map((n) => n.to);

export const Header = () => {
  const { pathname } = useLocation();
  const { demoMode, setDemoMode, timeframe, setTimeframe } = useAppState();
  return (
    <AppHeader>
      <AppHeader.Navigation>
        <AppHeader.Logo as={Link} to="/" appName="Satellite Ops" />
        {NAV.map((n) => (
          <AppHeader.NavigationItem key={n.to} as={Link} to={n.to} isSelected={pathname === n.to}>
            {n.label}
          </AppHeader.NavigationItem>
        ))}
      </AppHeader.Navigation>
      <AppHeader.ActionItems>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <AutoCycle routes={ROUTES} />
          <span className="sat-header-sep" />
          <Chips<Timeframe>
            options={TIMEFRAMES.map((t) => ({ value: t.value, label: t.label }))}
            value={timeframe}
            onChange={setTimeframe}
          />
          <span className={`sat-mode-badge ${demoMode ? "demo" : "live"}`}>
            <span className="dot" />
            {demoMode ? "DEMO" : "LIVE"}
          </span>
          <Switch value={demoMode} onChange={(v) => setDemoMode(v)} name="demo-mode">
            Demo mode
          </Switch>
        </div>
      </AppHeader.ActionItems>
    </AppHeader>
  );
};
