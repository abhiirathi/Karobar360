"use client";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { reportError } from "@/components/ErrorReporter";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportError(error, "app"); Sentry.captureException(error); }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, background: "#d3d8d0", color: "#1c2420" }}>
        <div style={{ maxWidth: 420, textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 22, margin: 0 }}>Sankhya OS hit a problem</h1>
          <p style={{ color: "#4b5550" }}>Your saved data is safe. We have been told about it.</p>
          <button onClick={reset} style={{ marginTop: 12, padding: "10px 18px", borderRadius: 999, border: 0, background: "#0f5a3f", color: "white", fontSize: 15 }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
