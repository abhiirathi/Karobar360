"use client";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_STONE, STONES, STONE_STORE, isStone, stoneTexture, type StoneKey } from "@/lib/stones";

// Home page hero: a block of the chosen stone is cut into slabs by a gang saw, then the slabs stand apart.
// Picking another stone re-themes the site (html[data-stone], see globals.css) and cuts a new block.
const N = 8;

export default function StoneHero() {
  const [stone, setStone] = useState<StoneKey | null>(null);
  const [run, setRun] = useState(0);
  // The block's size in pixels: every slab shows its own strip of one texture, so the cut faces line up.
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const s = document.documentElement.dataset.stone;
    setStone(isStone(s) ? s : DEFAULT_STONE);
  }, []);

  const pick = (k: StoneKey) => {
    if (k === stone) { setRun((r) => r + 1); return; }
    setStone(k);
    setRun((r) => r + 1);
    document.documentElement.dataset.stone = k;
    try { localStorage.setItem(STONE_STORE, k); } catch {}
  };

  const tex = stone ? stoneTexture(stone) : undefined;
  const current = STONES.find((s) => s.key === stone);

  return (
    <div>
      <div ref={box} className="relative h-[230px] sm:h-[340px] lg:h-[400px]" aria-hidden>
        {tex && size.w > 0 && (
          <div key={`${stone}-${run}`} className="block-cut absolute inset-0 [perspective:1800px]">
            {Array.from({ length: N }, (_, i) => (
              <div
                key={i}
                className="slab absolute inset-y-0 overflow-hidden"
                style={{
                  left: `${(i / N) * 100}%`,
                  width: `${100 / N}%`,
                  backgroundImage: tex,
                  backgroundSize: `${size.w}px ${size.h}px`,
                  backgroundPosition: `${-(i * size.w) / N}px 0`,
                  ["--o" as string]: i - (N - 1) / 2,
                  ["--i" as string]: i,
                }}
              />
            ))}
            {Array.from({ length: N - 1 }, (_, i) => (
              <div key={i} className="cut-line absolute inset-y-0 w-[2px] -translate-x-1/2" style={{ left: `${((i + 1) / N) * 100}%` }} />
            ))}
            <div className="saw absolute inset-x-[-12px] h-[3px] rounded-full" />
          </div>
        )}
      </div>

      <div className="mt-8 flex flex-col gap-4 sm:mt-10 lg:flex-row lg:items-center lg:gap-8">
        <p className="shrink-0 text-[0.95rem] text-ink-2">Choose a stone</p>
        <div role="group" aria-label="Stone" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {STONES.map((s) => (
            <button
              key={s.key}
              onClick={() => pick(s.key)}
              aria-pressed={s.key === stone}
              className={`focusable flex shrink-0 items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-4 text-left transition-colors duration-300 ${s.key === stone ? "bg-surface text-ink" : "text-ink-2 hover:bg-surface/60 hover:text-ink"}`}
            >
              <span className={`size-8 shrink-0 rounded-full ring-1 ring-black/10 transition-transform duration-300 ${s.key === stone ? "scale-100" : "scale-90"}`} style={{ backgroundImage: stoneTexture(s.key), backgroundSize: "600% 300%", backgroundPosition: "40% 50%" }} />
              <span className="text-[0.92rem] font-medium leading-tight">{s.name}</span>
            </button>
          ))}
        </div>
        {current && <p className="text-[0.9rem] text-ink-3 lg:ml-auto" aria-live="polite">{current.kind}</p>}
      </div>
    </div>
  );
}
