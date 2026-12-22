"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { at, texUrl } from "@/lib/market/stones";
import { nf } from "@/lib/market/calc";
import StockLink from "./store/StockLink";

export type RackStone = { key: string; name: string; lots: number; sqft: number; href: string; /** only the sample company has it */ sample?: boolean; /** the company's own photo of it, in place of our drawing */ img?: string; /** on a company's own page: the filter that shows these */ pick?: { slug: string; q: string } };
/** The slab in front at first: the middle one, or the nearest to it that is in stock. */
const startOf = (xs: RackStone[]) => xs.map((x, i) => ({ i, d: Math.abs(i - Math.min(5, Math.floor((xs.length - 1) / 2))) + (x.lots ? 0 : 100) })).sort((a, b) => a.d - b.d)[0]?.i ?? 0;

// Where a slab stands for its distance `o` from the front: the one in front faces you, the rest stand edge-on behind it.
function place(o: number, phone: boolean) {
  const a = Math.abs(o), s = Math.sign(o), t = Math.min(1, a), gap = phone ? 11.5 : 6.6;
  const x = s * (t * (phone ? 41 : 25) + Math.max(0, a - 1) * gap);
  const z = 60 - t * 170 - Math.max(0, a - 1) * 26;
  return { tf: `translate3d(${x.toFixed(3)}vw,0,${z.toFixed(1)}px) rotateY(${(-s * t * 66).toFixed(2)}deg)`, shade: Math.min(0.5, t * 0.16 + Math.max(0, a - 1) * 0.045), shine: Math.max(0, 1 - a) };
}

const face = (x: RackStone, small?: boolean) => (x.img ? at(x.img, small ? 720 : 1280) : texUrl(x.key.split("|")[0], small));

/** Slabs standing in a rack. Drag, use the arrow keys or tap a slab to bring it to the front. */
export default function Rack({ stones }: { stones: RackStone[] }) {
  const [START] = useState(() => startOf(stones));
  const stage = useRef<HTMLDivElement>(null), pos = useRef(START), aim = useRef(START), raf = useRef(0);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const [front, setFront] = useState(START), [sharp, setSharp] = useState(-1);
  const max = stones.length - 1;

  const paint = useCallback(() => {
    const el = stage.current;
    if (!el) return;
    const phone = window.innerWidth < 640;
    [...el.children].forEach((c, i) => {
      const n = c as HTMLElement;
      if (!n.dataset.slab) return;
      const p = place(i - pos.current, phone);
      n.style.transform = p.tf;
      n.style.setProperty("--shade", String(p.shade));
      n.style.setProperty("--shine", String(p.shine));
      n.style.setProperty("--sweep", `${(pos.current - i) * 160}%`);
      n.style.zIndex = String(100 - Math.round(Math.abs(i - pos.current) * 4));
      n.style.visibility = Math.abs(i - pos.current) > (phone ? 5 : 9) ? "hidden" : "visible";
    });
  }, []);
  const run = useCallback(() => {
    cancelAnimationFrame(raf.current);
    let t0 = performance.now();
    const step = (t: number) => {
      const dt = Math.min(0.05, (t - t0) / 1000); t0 = t;
      const d = aim.current - pos.current;
      pos.current += d * (1 - Math.exp(-dt * 7.5));
      if (Math.abs(d) < 0.002) pos.current = aim.current;
      paint();
      if (pos.current !== aim.current) raf.current = requestAnimationFrame(step); else setSharp(Math.round(aim.current));
    };
    raf.current = requestAnimationFrame(step);
  }, [paint]);
  const go = useCallback((i: number) => { const n = Math.max(0, Math.min(max, i)); aim.current = n; setFront(Math.round(n)); run(); }, [max, run]);

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) { paint(); setSharp(START); }
    else { pos.current = max; aim.current = START; run(); } // riffle through the whole rack once, then settle
    const rs = () => paint();
    window.addEventListener("resize", rs);
    return () => { cancelAnimationFrame(raf.current); window.removeEventListener("resize", rs); };
  }, [max, paint, run, START]);

  const s = stones[front];
  return (
    <div>
      <div
        className="rack focusable" role="group" aria-roledescription="carousel" aria-label="Stones in the rack" tabIndex={0}
        onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); go(front + 1); } if (e.key === "ArrowLeft") { e.preventDefault(); go(front - 1); } }}
        onPointerDown={(e) => { drag.current = { x: e.clientX, from: aim.current, moved: false }; }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          if (!d.moved && Math.abs(dx) > 7) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); }
          if (d.moved) { aim.current = Math.max(-0.35, Math.min(max + 0.35, d.from - dx / (window.innerWidth * 0.075))); setFront(Math.max(0, Math.min(max, Math.round(aim.current)))); run(); }
        }}
        onPointerUp={(e) => {
          const d = drag.current; drag.current = null;
          if (d?.moved) { go(Math.round(aim.current)); return; }
          const hit = (e.target as HTMLElement).closest<HTMLElement>("[data-slab]");
          if (hit && Number(hit.dataset.slab) - 1 !== front) go(Number(hit.dataset.slab) - 1);
        }}
        onPointerCancel={() => { drag.current = null; go(Math.round(aim.current)); }}
      >
        <div ref={stage} className="rack-stage" aria-hidden>
          {stones.map((x, i) => {
            const p = place(i - START, false), bg = `url(${face(x, sharp !== i)})`;
            return (
              <div key={x.key} data-slab={i + 1} className="rack-slab" style={{ transform: p.tf, zIndex: 100 - Math.abs(i - START) * 4, ["--shade" as string]: p.shade, ["--shine" as string]: p.shine }}>
                <div className="rack-edge" data-side="l" style={{ backgroundImage: `url(${face(x, true)})` }} />
                <div className="rack-edge" data-side="r" style={{ backgroundImage: `url(${face(x, true)})` }} />
                <div className="rack-face" style={{ backgroundImage: bg }} />
                <div className="rack-mirror" style={{ backgroundImage: `url(${face(x, true)})` }} />
              </div>
            );
          })}
        </div>
      </div>

      <div className="mk-wrap relative z-10 mt-1 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex gap-1.5">
          <button type="button" className="focusable grid size-11 place-items-center rounded-full bg-surface transition-colors hover:bg-surface-2 disabled:opacity-40" aria-label="Previous stone" disabled={front <= 0} onClick={() => go(front - 1)}><ChevronLeft size={20} /></button>
          <button type="button" className="focusable grid size-11 place-items-center rounded-full bg-surface transition-colors hover:bg-surface-2 disabled:opacity-40" aria-label="Next stone" disabled={front >= max} onClick={() => go(front + 1)}><ChevronRight size={20} /></button>
        </div>
        <div key={s.key} className="fade-in min-w-0" aria-live="polite">
          <span className="cond text-[1.9rem] sm:text-[2.3rem]" translate="no">{s.name}</span>
          <span className="num ml-3 text-[0.98rem] text-ink-2">{s.lots ? `${nf(s.sqft)} sq ft in ${s.lots} ${s.sample ? "sample " : ""}lot${s.lots === 1 ? "" : "s"} right now` : "None listed today"}</span>
        </div>
        {s.pick ? <StockLink slug={s.pick.slug} f={{ q: s.pick.q }} className="btn btn-quiet !bg-surface sm:ml-auto">See these slabs</StockLink> : <Link href={s.lots ? s.href : `/marketplace/requirement?stone=${encodeURIComponent(s.name)}`} className="btn btn-quiet sm:ml-auto">{s.lots ? "See these slabs" : "Ask companies for it"}</Link>}
      </div>
    </div>
  );
}
