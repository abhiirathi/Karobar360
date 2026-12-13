"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

// Photo carousel under "Trusted by": one slide per business line, always mine → manufacturing unit → distribution.
// Photographs: Unsplash (quarry) and Pexels (unit, depot), both free licences, credited in the footer.
const unsplash = (id: string) => (w: number) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=74`;
const pexels = (id: string) => (w: number) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`;

const SLIDES = [
  { key: "mine", label: "Mines", line: "Every block counted at the quarry: tonnes, royalty and e-Rawanna.", src: unsplash("photo-1551458601-14e8150ece4b"), alt: "Terraced white marble quarry with cut blocks and a pool of green water" },
  { key: "unit", label: "Manufacturing unit", line: "Blocks cut into slabs, at the real cost per sq ft.", src: pexels("30112375"), alt: "Bridge saw cutting a white marble slab inside a stone factory" },
  { key: "depot", label: "Distribution", line: "Slab stock, reservations and invoices at the depot.", src: pexels("30112371"), alt: "Polished marble slabs standing in racks at a stone depot" },
] as const;

const EVERY = 5500;

export default function StageCarousel() {
  const [i, setI] = useState(0);
  return (
    <>
      <StagePhotos i={i} setI={setI} />
      <StageHeadline i={i} setI={setI} />
    </>
  );
}

function StagePhotos({ i, setI }: { i: number; setI: React.Dispatch<React.SetStateAction<number>> }) {
  const [paused, setPaused] = useState(false);
  // Drag or swipe the photos: the one on screen follows the pointer, and letting go past 60 px moves to the next or previous.
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const go = (step: number) => setI((n) => (n + step + SLIDES.length) % SLIDES.length);
  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    setPaused(true);
  };
  const onMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const x = e.clientX - s.x;
    if (Math.abs(x) > 6 && Math.abs(x) > Math.abs(e.clientY - s.y)) { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); setDx(x); }
  };
  const onUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s || s.id !== e.pointerId) return;
    const x = e.clientX - s.x;
    if (Math.abs(x) > 60) go(x < 0 ? 1 : -1);
    setDx(0);
    if (e.pointerType !== "mouse") setPaused(false);
  };

  useEffect(() => {
    const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (paused || still) return;
    const t = setTimeout(() => setI((n) => (n + 1) % SLIDES.length), EVERY);
    return () => clearTimeout(t);
  }, [i, paused]);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Mines, manufacturing units and distribution"
      className="focusable relative h-[480px] select-none overflow-hidden bg-night text-white sm:h-[580px]"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      style={{ touchAction: "pan-y", cursor: dx ? "grabbing" : "grab" }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {SLIDES.map((s, n) => (
        <div
          key={s.key}
          role="group"
          aria-roledescription="slide"
          aria-label={`${n + 1} of ${SLIDES.length}: ${s.label}`}
          aria-hidden={n !== i}
          className={`absolute inset-0 ${dx ? "" : "transition-[opacity,transform] duration-700 ease-out"} motion-reduce:transition-none ${n === i ? "opacity-100" : "opacity-0"}`}
          style={n === i && dx ? { transform: `translateX(${dx * 0.6}px)`, opacity: Math.max(0.55, 1 - Math.abs(dx) / 900) } : undefined}
        >
          <img
            src={s.src(1800)}
            srcSet={`${s.src(900)} 900w, ${s.src(1800)} 1800w, ${s.src(2600)} 2600w`}
            sizes="100vw"
            alt={s.alt}
            loading="lazy"
            draggable={false}
            className="parallax-img absolute inset-0 h-full w-full object-cover"
          />
        </div>
      ))}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/0" aria-hidden />

      <div className="relative mx-auto flex h-full max-w-7xl items-end justify-between gap-6 px-5 pb-8 sm:px-8 sm:pb-10">
        <p aria-live="polite" className="max-w-[44ch] text-base text-white/90 sm:text-lg">
          <span className="mr-3 font-mono text-sm text-white/60">0{i + 1} / 0{SLIDES.length}</span>{SLIDES[i].line}
        </p>
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex gap-1.5">
            {SLIDES.map((s, n) => (
              <button key={s.key} type="button" onClick={() => setI(n)} aria-label={`Show ${s.label}`} aria-current={n === i} className="grid h-8 place-items-center">
                <span className="relative block h-[3px] w-8 overflow-hidden rounded-full bg-white/30 sm:w-12">
                  {n < i && <span className="absolute inset-0 bg-white" />}
                  {n === i && <span key={i} className={`absolute inset-0 origin-left bg-white ${paused ? "" : "stage-progress"}`} style={{ animationDuration: `${EVERY}ms` }} />}
                </span>
              </button>
            ))}
          </div>
          <div className="hidden gap-1.5 sm:flex">
            <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="grid h-10 w-10 place-items-center rounded-full bg-white/15 backdrop-blur transition-colors hover:bg-white/25 active:scale-95"><ChevronLeft size={18} /></button>
            <button type="button" onClick={() => go(1)} aria-label="Next photo" className="grid h-10 w-10 place-items-center rounded-full bg-white/15 backdrop-blur transition-colors hover:bg-white/25 active:scale-95"><ChevronRight size={18} /></button>
          </div>
        </div>
      </div>
    </section>
  );
}

/** The line under the photos. Its three businesses are the carousel's controls: the one on screen is lit in stone. */
export function StageHeadline({ i, setI }: { i: number; setI: (n: number) => void }) {
  const word = (n: number, text: string) => (
    <button
      type="button"
      onClick={() => setI(n)}
      aria-pressed={n === i}
      className={`stage-word relative inline-block whitespace-nowrap transition-colors duration-500 ${n === i ? "text-accent" : "text-ink hover:text-accent"}`}
    >
      {text}
      <span
        aria-hidden
        className={`absolute inset-x-0 -bottom-0.5 h-[0.1em] rounded-full transition-transform duration-700 ease-out ${n === i ? "scale-x-100" : "scale-x-0"} origin-left`}
        style={{ backgroundImage: "var(--stone-tex)", backgroundSize: "1200px 600px", backgroundPosition: `${-n * 260}px -120px` }}
      />
    </button>
  );
  return (
    <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16">
      <p className="mb-4 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.18em] text-ink-3">
        <span className="h-px w-10 bg-current" aria-hidden />Quarry to invoice, one system
      </p>
      <h2 className="cond text-[1.9rem] leading-[1.1] sm:text-[2.2rem] lg:whitespace-nowrap lg:text-[clamp(1.9rem,2.8vw,2.6rem)]">
        For {word(0, "mines")}, {word(1, "manufacturing units")} and {word(2, "distribution")},{" "}
        <span className="relative whitespace-nowrap">
          anywhere.
          <svg aria-hidden viewBox="0 0 200 12" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full text-accent/60 sm:-bottom-3">
            <path d="M2 8 C 50 2, 120 2, 198 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </span>
      </h2>
    </div>
  );
}
