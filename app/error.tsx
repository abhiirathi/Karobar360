"use client";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { reportError } from "@/components/ErrorReporter";

// A screen crashed: tell the team (error log and Sentry) and offer a way back instead of a blank page.
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportError(error, "screen"); Sentry.captureException(error); }, [error]);
  return (
    <div className="grid min-h-[60vh] place-items-center px-6">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Something went wrong on this screen</h1>
        <p className="mt-2 text-ink-2">Your saved data is safe. We have been told about it. Try again, or go back to the dashboard.</p>
        <div className="mt-5 flex justify-center gap-2">
          <button className="btn btn-primary" onClick={reset}>Try again</button>
          <button className="btn btn-quiet" onClick={() => { location.href = location.pathname.startsWith("/stone") ? location.pathname.split("?")[0] : "/"; }}>Go to the start</button>
        </div>
      </div>
    </div>
  );
}
