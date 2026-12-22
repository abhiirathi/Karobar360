import { MARKET_PUBLIC } from "@/lib/market/open";
import Link from "next/link";
import { CalendarCheck, MessageCircle, Phone } from "lucide-react";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { LangSwitch } from "@/components/stone/LangSwitch";
import TrustedBy from "@/components/TrustedBy";
import InstallApp from "@/components/InstallApp";
import HowVideos from "@/components/HowVideos";
import StoneHero from "@/components/StoneHero";
import StageCarousel from "@/components/StageCarousel";
import { DEFAULT_STONE, STONES, stoneTexture } from "@/lib/stones";
import QuoteForm from "@/components/QuoteForm";
import { SALES, CALL_PHONES, waLink } from "@/lib/contact";

const d = (ms: number) => ({ ["--d" as string]: `${ms}ms` }) as React.CSSProperties;


const FEATURES = [
  ["Block register", "Buy by tonne or CBM with royalty, e-Rawanna and freight. Gate weighment flags any block more than 5% off the supplier’s weight."],
  ["Real cost per sq ft", "Sawing, polishing, power and broken slabs are spread over each lot, so you know the true cost before you quote a rate."],
  ["Slab stock and GST bills", "Slab-by-slab stock by lot and grade, GST invoices, e-invoice and e-way bill files, and export to Tally."],
  ["Imported blocks", "Italian and Turkish blocks with FOB or CIF terms, customs and landed cost per CBM."],
];

// The chosen stone's texture as --stone-tex, for the small stone strips further down the page.
const STONE_CSS = `.site{--stone-tex:${stoneTexture(DEFAULT_STONE)}}` + STONES.map((s) => `[data-stone="${s.key}"] .site{--stone-tex:${stoneTexture(s.key)}}`).join("");

export default function Home() {
  return (
    <div className="site min-h-screen">
      <style dangerouslySetInnerHTML={{ __html: STONE_CSS }} />
      <header className="mx-auto flex max-w-7xl items-center gap-2 px-5 py-5 sm:gap-8 sm:px-8">
        <Logo />
        <nav className="hidden items-center gap-7 text-[0.95rem] text-ink-2 md:flex">
          <a href="#how" className="hover:text-ink">How it works</a>
          <a href="#features" className="hover:text-ink">Features</a>
          {MARKET_PUBLIC && <Link href="/marketplace" className="hover:text-ink">Marketplace</Link>}
          <Link href="/pricing" className="hover:text-ink">Pricing</Link>
          <Link href="/contact" className="hover:text-ink">Contact</Link>
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <LangSwitch /><ThemeToggle />
          <Link href="/stone" className="btn btn-quiet btn-sm">Sign in</Link>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-7xl px-5 pb-6 pt-8 sm:px-8 lg:pt-14">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:items-end lg:gap-14">
            <h1 className="cond enter text-[3.3rem] sm:text-[5rem] lg:text-[6.2rem]" style={d(0)}>
              Marble, granite and sandstone, tracked from quarry to invoice.
            </h1>
            <div className="enter lg:pb-2" style={d(90)}>
              <p className="max-w-[44ch] text-[1.08rem] leading-relaxed text-ink-2 sm:text-lg">
                Count every block at the mine, cost every slab at the saw and bill every sale from the depot. Works both online/offline.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a href="#demo" className="btn btn-primary !px-5 !py-3 text-base">
                  <CalendarCheck size={18} />Contact us for demo
                </a>
                <InstallApp className="!px-5 !py-3 text-base" />
              </div>
            </div>
          </div>

          <div className="mt-12 lg:mt-16"><StoneHero /></div>
        </section>

        <TrustedBy />

        <StageCarousel />

        <section id="how" className="scroll-mt-6 bg-surface">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
            <h2 className="cond text-[2.6rem] sm:text-[3.6rem] lg:text-[clamp(3.2rem,4.6vw,4.4rem)] lg:[text-wrap:nowrap]!">See it done, one section at a time.</h2>
            <div className="mt-12"><HowVideos /></div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-7xl scroll-mt-6 px-5 py-20 sm:px-8 lg:py-28">
          <h2 className="cond text-[2.6rem] sm:text-[3.6rem] lg:text-[clamp(3.2rem,4.6vw,4.4rem)] lg:[text-wrap:nowrap]!">Made for the way stone is bought, cut and sold.</h2>
          <dl className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(([t, s]) => (
              <div key={t}>
                <dt className="text-[1.08rem] font-semibold">{t}</dt>
                <dd className="mt-2 text-ink-2">{s}</dd>
              </div>
            ))}
          </dl>
        </section>

        {MARKET_PUBLIC && <section className="relative overflow-hidden bg-night bg-cover bg-center text-white" style={{ backgroundImage: "linear-gradient(90deg, rgba(8,26,19,0.88), rgba(8,26,19,0.45)), url(/market/stones/udaipur.webp)" }}>
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
            <h2 className="cond max-w-[16ch] text-[2.6rem] sm:text-[3.6rem] lg:text-[4.6rem]">Your stock, open to every buyer.</h2>
            <p className="mt-5 max-w-[52ch] text-lg text-white/80">Architects, builders and homeowners search the SankhyaOS Marketplace for stone. Put your page there and your live stock fills it: a lot you bill is gone from the page at once.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/marketplace" className="btn !px-5 !py-3 bg-white text-base text-[#12241c] hover:bg-white/90">Open the marketplace</Link>
              <Link href="/marketplace/sell" className="btn !px-5 !py-3 bg-white/15 text-base text-white hover:bg-white/25">Sell your stone there</Link>
            </div>
          </div>
        </section>}

        <section className="relative bg-night text-night-ink" style={{ backgroundImage: `linear-gradient(rgba(10,11,11,0.55), rgba(10,11,11,0.55)), ${stoneTexture("galaxy")}`, backgroundSize: "auto, 1200px 600px" }}>
          <div id="demo" className="mx-auto grid max-w-7xl scroll-mt-6 gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:items-center lg:gap-16 lg:py-24">
            <div>
              <h2 className="cond text-[2.6rem] sm:text-[3.6rem]">See it running on your own mine, unit or depot.</h2>
              <p className="mt-5 max-w-[40ch] text-lg text-night-ink/70">Pricing depends on how many mines, units and depots you run. Book a demo and we will send you a quote.</p>
              <div className="mt-8 flex flex-col items-start gap-3 text-[0.95rem] text-night-ink/70">
                <span>Prefer to talk now?</span>
                <a href={waLink("Hi, I'd like a demo of Sankhya OS for my stone business.")} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-night-ink underline-offset-4 hover:underline"><MessageCircle size={15} />WhatsApp</a>
                {CALL_PHONES.map((p) => <a key={p.whatsapp} href={`tel:+${p.whatsapp}`} className="num inline-flex items-center gap-1.5 text-night-ink underline-offset-4 hover:underline"><Phone size={15} />{p.phoneLabel}</a>)}
              </div>
            </div>
            <div className="text-ink"><QuoteForm kind="demo" /></div>
          </div>
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/10 px-5 py-8 text-sm text-night-ink/60 sm:px-8">
            <span className="font-semibold text-night-ink">Sankhya OS</span>
            <span>Software for natural stone businesses</span>
            <span>Photographs: Unsplash, Pexels</span>
            {MARKET_PUBLIC && <Link href="/marketplace" className="hover:text-night-ink sm:ml-auto">Marketplace</Link>}
            <Link href="/pricing" className={`hover:text-night-ink ${MARKET_PUBLIC ? "" : "sm:ml-auto"}`}>Pricing</Link>
            <Link href="/contact" className="hover:text-night-ink">Contact</Link>
            <Link href="/stone" className="hover:text-night-ink">Sign in</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
