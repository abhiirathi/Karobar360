"use client";
import { PencilLine } from "lucide-react";
import { ago, clearDraft, draftScope, useDrafts } from "@/lib/stone/drafts";
import type { Ctx } from "./StoneApp";

/** On every screen: forms filled in part and not saved yet, with Continue (opens the form as it was) and Discard. */
export function DraftBar({ ctx }: { ctx: Ctx }) {
  const list = useDrafts(draftScope(ctx.mode, ctx.me?.orgId));
  if (!list.length) return null;
  return (
    <div className="no-print mb-5 space-y-2">
      {list.map((d) => (
        <div key={d.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-surface px-4 py-3 text-[0.9rem]">
          <PencilLine size={16} className="shrink-0 text-accent" />
          <span className="min-w-0">
            <b className="font-semibold">{d.label}</b>{d.detail ? ` · ${d.detail}` : ""}
            <span className="text-ink-3"> · not saved yet · {ago(d.at)}</span>
          </span>
          <div className="ml-auto flex gap-2">
            <button className="btn btn-primary btn-sm" onClick={() => ctx.go(d.view, d.sub)}>Continue</button>
            <button className="btn btn-quiet btn-sm" onClick={() => clearDraft(d.key)}>Discard</button>
          </div>
        </div>
      ))}
    </div>
  );
}
