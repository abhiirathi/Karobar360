import Image from "next/image";

// Customer logos under the hero, in their own colours. Three logos sit still; no scrolling strip.
const LOGOS = [
  { name: "World Class", src: "/logos/world-class.png", w: 403 },
  { name: "Vaid Stonex", src: "/logos/vaid-stonex.png", w: 427 },
  { name: "UGI", src: "/logos/ugi.png", w: 278, darkInvert: true }, // black logo: turn light in dark mode
];

export default function TrustedBy() {
  const H = 36;
  return (
    <section aria-label="Customers" className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-14 sm:flex-row sm:items-center sm:gap-12 sm:px-8 lg:py-16">
      <p className="shrink-0 text-[0.95rem] text-ink-2">Used by stone firms in Kishangarh</p>
      <ul className="flex flex-wrap items-center gap-x-8 gap-y-5 sm:gap-x-12">
        {LOGOS.map((l) => (
          <li key={l.name}>
            <Image src={l.src} alt={l.name} height={H} width={Math.round((l.w / 160) * H)} sizes="160px" draggable={false}
              className={`block select-none ${l.darkInvert ? "dark:invert" : ""}`} style={{ height: H, width: Math.round((l.w / 160) * H) }} />
          </li>
        ))}
      </ul>
    </section>
  );
}
