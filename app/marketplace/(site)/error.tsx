"use client";
import { useEffect } from "react";
import { reportError } from "@/components/ErrorReporter";

// The stock could not be read (or a page broke): say so and offer another try, instead of "not found" or an empty list.
export default function MarketError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { reportError(error, "screen"); }, [error]);
  return (
    <div className="mk-wrap pt-16">
      <h1 className="cond text-[3rem] sm:text-[4.4rem]">The stock did not load</h1>
      <p className="mt-4 max-w-[50ch] text-[1.05rem] text-ink-2">We could not reach the companies&rsquo; stock just now. We have been told about it. Try again in a moment.</p>
      <div className="mt-7 flex flex-wrap gap-2"><button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button><a className="btn btn-quiet" href="/marketplace">Marketplace home</a></div>
    </div>
  );
}
