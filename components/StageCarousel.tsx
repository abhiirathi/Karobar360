"use client";

import { useEffect, useState } from "react";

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
      className="relative h-[480px] overflow-hidden bg-night text-white sm:h-[580px]"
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
          className={`absolute inset-0 transition-opacity duration-1000 ease-out motion-reduce:transition-none ${n === i ? "opacity-100" : "opacity-0"}`}
        >
          <img
            src={s.src(1800)}
            srcSet={`${s.src(900)} 900w, ${s.src(1800)} 1800w, ${s.src(2600)} 2600w`}
            sizes="100vw"
            alt={s.alt}
            loading="lazy"
            className="parallax-img absolute inset-0 h-full w-full object-cover"
          />
        </div>
      ))}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/0" aria-hidden />

      <div className="relative mx-auto flex h-full max-w-7xl items-end justify-between gap-6 px-5 pb-8 sm:px-8 sm:pb-10">
        <p aria-live="polite" className="max-w-[44ch] text-base text-white/90 sm:text-lg">
          <span className="mr-3 font-mono text-sm text-white/60">0{i + 1} / 0{SLIDES.length}</span>{SLIDES[i].line}
        </p>
        <div className="flex shrink-0 gap-1.5" aria-hidden>
          {SLIDES.map((s, n) => (
            <span key={s.key} className="relative h-[3px] w-8 overflow-hidden rounded-full bg-white/30 sm:w-12">
              {n < i && <span className="absolute inset-0 bg-white" />}
              {n === i && <span key={i} className={`absolute inset-0 origin-left bg-white ${paused ? "" : "stage-progress"}`} style={{ animationDuration: `${EVERY}ms` }} />}
            </span>
          ))}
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
        For {word(0, "mines")}, {word(1, "manufacturing units")} and {word(2, "distribution")} across{" "}
        <span className="relative whitespace-nowrap">
          Rajasthan.
          <svg aria-hidden viewBox="0 0 200 12" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full text-accent/60 sm:-bottom-3">
            <path d="M2 8 C 50 2, 120 2, 198 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </span>
      </h2>
    </div>
  );
}
