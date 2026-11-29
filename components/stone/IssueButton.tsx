"use client";
import { useState } from "react";
import { Factory } from "lucide-react";

/**
 * Sends a block to the saw. Asks once before doing it, because the block then leaves godown stock
 * and its cost starts moving into slabs.
 */
export default function IssueButton({ no, onIssue }: { no: string; onIssue: () => void }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button className="btn btn-quiet btn-sm" onClick={() => setAsk(true)}><Factory size={13} />Start processing</button>;
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.82rem]">
      <span className="whitespace-nowrap text-ink-2">Send {no} to the saw?</span>
      <button className="btn btn-primary btn-sm" onClick={() => { setAsk(false); onIssue(); }}>Yes</button>
      <button className="btn btn-quiet btn-sm" onClick={() => setAsk(false)}>No</button>
    </span>
  );
}
