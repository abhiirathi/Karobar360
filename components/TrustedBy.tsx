import Image from "next/image";

// Customer logos under the hero, in their own colours, on a strip that scrolls on its own (still with reduced motion).
const LOGOS = [
  { name: "World Class", src: "/logos/world-class.png", w: 403 },
  { name: "Vaid Stonex", src: "/logos/vaid-stonex.png", w: 427 },
  { name: "UGI", src: "/logos/ugi.png", w: 278, darkInvert: true }, // black logo: turn light in dark mode
];

/** Enough copies of the logos to fill a wide screen; the strip moves by exactly one half, so it loops without a jump. */
const RUN = Array.from({ length: 4 }, () => LOGOS).flat();

export default function TrustedBy() {
  const H = 40;
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center gap-16 pr-16 sm:gap-24 sm:pr-24" aria-hidden={hidden || undefined}>
      {RUN.map((l, n) => (
        <li key={`${l.name}-${n}`} className="shrink-0">
          <Image src={l.src} alt={hidden || n >= LOGOS.length ? "" : l.name} height={H} width={Math.round((l.w / 160) * H)} sizes="180px" draggable={false}
            className={`block select-none opacity-90 transition-opacity hover:opacity-100 ${l.darkInvert ? "dark:invert" : ""}`} style={{ height: H, width: Math.round((l.w / 160) * H) }} />
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label="Trusted by" className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16">
      <p className="mb-7 flex items-center gap-3 text-sm font-semibold uppercase tracking-[0.18em] text-ink-2">
        <span className="h-px w-10 bg-current" aria-hidden />Trusted by
      </p>
      <div className="marquee relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
        <div className="marquee-track flex w-max">
          {row(false)}
          {row(true)}
        </div>
      </div>
    </section>
  );
}
