"use client";
import { useState } from "react";
import { EyeOff, Settings2 } from "lucide-react";
import type { PageState } from "@/lib/market/types";
import { useLiveMap } from "../live";
import { useWhere } from "../where";

/**
 * A page its company switched off looks off to the company too: it says what buyers get, instead of drawing the page as if
 * nothing had changed. Its team can still look at it. A page never opened yet is drawn, so it can be checked first.
 * Follows the switch in Settings while this tab stays open.
 */
export default function ClosedPage({ state, children }: { state: PageState; children: React.ReactNode }) {
  const live = useLiveMap(), { main } = useWhere(), [look, setLook] = useState(false);
  const down = state === "down", closed = down || (live.on === true ? false : state === "off" || (state === "open" && live.on === false));
  if (!closed || look) return <>
    {closed && <p className="bg-warn-soft px-4 py-2.5 text-center text-[0.92rem] font-medium">Only your team sees this. Buyers get “This page is not here”. <button type="button" className="underline underline-offset-4" onClick={() => setLook(false)}>Close the preview</button></p>}
    {children}
  </>;
  return (
    <main id="main" className="mk-wrap min-h-[70vh] pt-14 sm:pt-20">
      <EyeOff size={30} strokeWidth={1.7} className="text-ink-3" aria-hidden />
      <h1 className="cond mt-5 text-[2.6rem] sm:text-[4rem]">{down ? "Your page is taken down" : "Your page is off"}</h1>
      <p className="mt-4 max-w-[56ch] text-[1.05rem] text-ink-2">{down ? "The SankhyaOS team took it down. Contact us to bring it back." : "You switched it off."} Buyers who open this link see “This page is not here”, and none of this stock is on the marketplace.</p>
      <div className="mt-7 flex flex-wrap gap-2">
        <a className="btn btn-primary" href={`${main}/stone?v=settings&t=market`}><Settings2 size={16} />Marketplace settings</a>
        <button type="button" className="btn btn-quiet" onClick={() => setLook(true)}>Preview it, only for my team</button>
      </div>
    </main>
  );
}
