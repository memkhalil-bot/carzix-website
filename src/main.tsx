import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import "./index.css";
import App from "./App";
import { shouldEnableVercelTelemetry } from "./lib/erpSupabaseConfig";

const enableVercelTelemetry = shouldEnableVercelTelemetry(
  import.meta.env.VITE_ERP_SUPABASE_URL,
  import.meta.env.PROD,
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    {enableVercelTelemetry && (
      <>
        <Analytics />
        <SpeedInsights />
      </>
    )}
  </StrictMode>
);
