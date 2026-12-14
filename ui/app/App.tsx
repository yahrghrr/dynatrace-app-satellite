import { PageLayout } from "@dynatrace/strato-components/layouts";
import React, { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { Header } from "./components/Header";
import { AppStateProvider } from "./state/AppState";
import "./theme.css";

const Overview = lazy(() => import("./pages/Overview").then((m) => ({ default: m.Overview })));
const Terminals = lazy(() => import("./pages/Terminals").then((m) => ({ default: m.Terminals })));
const Hub = lazy(() => import("./pages/Hub").then((m) => ({ default: m.Hub })));
const Infrastructure = lazy(() => import("./pages/Infrastructure").then((m) => ({ default: m.Infrastructure })));

export const App = () => {
  return (
    <AppStateProvider>
      <PageLayout>
        <PageLayout.Header>
          <Header />
        </PageLayout.Header>
        <PageLayout.Content>
          <Suspense fallback={<div className="sat-page sat-status">Initialising uplink…</div>}>
            <Routes>
              <Route path="/" element={<Overview />} />
              <Route path="/terminals" element={<Terminals />} />
              <Route path="/hub" element={<Hub />} />
              <Route path="/infrastructure" element={<Infrastructure />} />
            </Routes>
          </Suspense>
        </PageLayout.Content>
      </PageLayout>
    </AppStateProvider>
  );
};
