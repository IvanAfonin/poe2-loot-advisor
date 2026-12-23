import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Overlay } from "@/features/Overlay";
import { isOverlay } from "@/lib/backend";
import App from "./App";
import "./index.css";

if (isOverlay) document.body.style.background = "transparent";

createRoot(document.getElementById("root")!).render(<StrictMode>{isOverlay ? <Overlay /> : <App />}</StrictMode>);
