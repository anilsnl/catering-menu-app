import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/components.css";
import "./preview.css";
import { Preview } from "./Preview.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
);
