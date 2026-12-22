import Link from "next/link";
import { MARKET_NAME } from "@/lib/market/open";

/** The mark: an arched doorway cut in a slab, with one vein. */
export default function Brand({ className = "" }: { className?: string }) {
  return (
    <Link href="/marketplace" aria-label={`${MARKET_NAME} home`} className={`focusable inline-flex items-center gap-2.5 rounded-lg ${className}`}>
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden><path fill="var(--accent)" fillRule="evenodd" d="M3 5a2 2 0 0 1 2-2h22a2 2 0 0 1 2 2v24h-7V19.5c0-4.2-2.4-7.4-6-10.5-3.6 3.1-6 6.3-6 10.5V29H3V5Z" /><path d="M22.5 3.2c.6 3.4 4 4.4 3.2 8.2-.5 2.6 1.6 3.8 3.1 5.4" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.1" strokeLinecap="round" /></svg>
      <span className="mk-serif whitespace-nowrap text-[1.35rem] font-semibold leading-none">{MARKET_NAME}</span>
    </Link>
  );
}
