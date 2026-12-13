"use client";

import { useEffect, useState } from "react";

// Photo carousel under "Trusted by": one slide per business line, always mine → manufacturing unit → distribution.
// Photographs: Unsplash (quarry) and Pexels (unit, depot), both free licences, credited in the footer.
const unsplash = (id: string) => (w: number) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=74`;
const pexels = (id: string) => (w: number) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`;

const SLIDES = [
  { key: "mine", label: "Mines", line: "Every block counted at the quarry: tonnes, royalty and e-Rawanna.", src: unsplash("photo-1551458601-14e8150ece4b"), alt: "Terraced white marble quarry with cut blocks and a pool of green water" },
  { key: "unit", label: "Manufacturing units", line: "Blocks cut into slabs, at the real cost per sq ft.", src: pexels("30112375"), alt: "Bridge saw cutting a white marble slab inside a stone factory" },
  { key: "depot", label: "Distribution", line: "Slab stock, reservations and invoices at the depot.", src: pexels("30112371"), alt: "Polished marble slabs standing in racks at a stone depot" },
] as const;

const EVERY = 5500;

export default function StageCarousel() {
  const [i, setI] = useState(0);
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
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/0" aria-hidden />

      <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-end px-5 pb-10 sm:px-8 sm:pb-14">
        <h2 className="cond max-w-[20ch] text-[2.4rem] sm:text-[4rem]">For mines, manufacturing units and distribution across Rajasthan.</h2>
        <p aria-live="polite" className="mt-4 min-h-[1.6em] max-w-[46ch] text-base text-white/80 sm:text-lg">{SLIDES[i].line}</p>

        <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Choose a photo">
          {SLIDES.map((s, n) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={n === i}
              onClick={() => setI(n)}
              className={`relative overflow-hidden rounded-full border px-4 py-2 text-sm font-medium backdrop-blur transition-colors ${n === i ? "border-white bg-white text-night" : "border-white/35 bg-white/10 text-white hover:bg-white/20"}`}
            >
              {s.label}
              {n === i && !paused && (
                <span key={i} className="stage-progress absolute inset-x-0 bottom-0 h-[2px] origin-left bg-night/40" style={{ animationDuration: `${EVERY}ms` }} aria-hidden />
              )}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
