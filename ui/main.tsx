import React from "react";
import ReactDOM from "react-dom/client";
import { AppRoot } from "@dynatrace/strato-components/core";
import { BrowserRouter } from "react-router-dom";
import { App } from "./app/App";

// Mission-control look: keep the Strato tokens in dark mode regardless of the user's theme,
// so Strato components sit correctly on the app's space-dark background.
const root = document.documentElement;
const forceDark = () => {
  if (root.getAttribute("data-theme") !== "dark") root.setAttribute("data-theme", "dark");
};
forceDark();
new MutationObserver(forceDark).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

ReactDOM.createRoot(document.getElementById("root")!).render(
  <AppRoot>
    <BrowserRouter basename="ui">
      <App />
    </BrowserRouter>
  </AppRoot>,
);
