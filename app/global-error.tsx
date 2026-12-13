"use client";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

/** The last-resort screen when the whole app fails to draw: reports the error and offers a reload. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, background: "#d3d8d0", color: "#111412" }}>
        <div style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 24, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ margin: "0 0 20px", color: "#4a514c" }}>Sankhya OS has been told. Your saved data is safe.</p>
          <button onClick={() => window.location.reload()} style={{ background: "#0d6b4e", color: "#fff", border: 0, borderRadius: 999, padding: "10px 20px", fontSize: 15, cursor: "pointer" }}>Reload</button>
        </div>
      </body>
    </html>
  );
}
