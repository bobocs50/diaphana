import "@fontsource/figtree/300.css";
import "@fontsource/figtree/400.css";
import "@fontsource/figtree/500.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initApi } from "./api/client";
import { App } from "./App";
import { BareViewer } from "./BareViewer";
import "./styles.css";

const params = new URLSearchParams(location.search);
const glb = params.get("glb");
const root = createRoot(document.getElementById("root")!);

initApi().then(({ mock }) => {
  root.render(
    <StrictMode>{glb ? <BareViewer glb={glb} manifest={params.get("manifest")} layout={params.get("layout")} /> : <App mock={mock} />}</StrictMode>,
  );
});
