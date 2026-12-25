import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import App from "./App.jsx";
import { useDemoAuth } from "./demoAuth.js";
import "./index.css";

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConvexProviderWithAuth client={convex} useAuth={useDemoAuth}>
      <App />
    </ConvexProviderWithAuth>
  </StrictMode>,
);
