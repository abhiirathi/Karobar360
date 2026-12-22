import Link from "next/link";
import { COLOURS, texUrl } from "@/lib/market/stones";
import type { Listing } from "@/lib/market/types";

/** Stock by colour: a row of slabs on edge. The one you point at opens up. */
export default function Strips({ listings }: { listings: Listing[] }) {
  const n = new Map<string, number>();
  for (const x of listings) n.set(x.colour, (n.get(x.colour) ?? 0) + 1);
  return (
    <div className="strips">
      {COLOURS.filter((c) => c.key !== "multi").map((c) => (
        <Link key={c.key} href={`/marketplace/stones?colour=${c.key}`} className="strip focusable" aria-label={`${c.label} stone, ${n.get(c.key) ?? 0} listed`}>
          <span className="strip-img" style={{ backgroundImage: `url(${texUrl(c.tex)})` }} />
          <span className="strip-cap"><span className="block text-[1.15rem] font-semibold">{c.label}</span><span className="num block text-[0.88rem] text-white/75">{n.get(c.key) ? `${n.get(c.key)} ${n.get(c.key) === 1 ? "listing" : "listings"}` : "On request"}</span></span>
        </Link>
      ))}
    </div>
  );
}
