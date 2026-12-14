import React from "react";
import { Link, useLocation } from "react-router-dom";
import { AppHeader } from "@dynatrace/strato-components/layouts";
import { Switch } from "@dynatrace/strato-components/forms";
import { TIMEFRAMES, useAppState, type Timeframe } from "../state/AppState";
import { Chips } from "../viz/Neon";

const NAV = [
  { to: "/", label: "Mission Control" },
  { to: "/terminals", label: "Terminals" },
  { to: "/hub", label: "Hub & Chassis" },
  { to: "/infrastructure", label: "Infrastructure" },
];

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
