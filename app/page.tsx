import Link from "next/link";
import { CalendarCheck, MessageCircle, Phone } from "lucide-react";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import TrustedBy from "@/components/TrustedBy";
import InstallApp from "@/components/InstallApp";
import HowVideos from "@/components/HowVideos";
import StoneHero from "@/components/StoneHero";
import { DEFAULT_STONE, STONES, stoneTexture } from "@/lib/stones";
import QuoteForm from "@/components/QuoteForm";
import { SALES, waLink } from "@/lib/contact";

const d = (ms: number) => ({ ["--d" as string]: `${ms}ms` }) as React.CSSProperties;

// Quarry photograph: Unsplash (free licence), credited in the footer.
const quarry = (w: number) => `https://images.unsplash.com/photo-1551458601-14e8150ece4b?auto=format&fit=crop&w=${w}&q=74`;

const FEATURES = [
  ["Block register", "Buy by tonne or CBM with royalty, e-Rawanna and freight. Gate weighment flags any block more than 5% off the supplier’s weight."],
  ["Real cost per sq ft", "Sawing, polishing, power and broken slabs are spread over each lot, so you know the true cost before you quote a rate."],
  ["A QR label on every block", "Scan at the gate, yard or saw to open the block and update it. Any block can be traced from the quarry to the invoice."],
  ["Slab stock and GST bills", "Slab-by-slab stock by lot and grade, GST invoices, e-invoice and e-way bill files, and export to Tally."],
  ["Imported blocks", "Italian and Turkish blocks with FOB or CIF terms, customs and landed cost per CBM."],
  ["Works on a pen drive", "Run it offline on your own computer, with the data kept on the drive, or online from any phone."],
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
          <Link href="/pricing" className="hover:text-ink">Pricing</Link>
          <Link href="/contact" className="hover:text-ink">Contact</Link>
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <ThemeToggle />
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
                Count every block at the mine, cost every slab at the saw and bill every sale from the depot. In Hindi and English, online or on a pen drive.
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

        <section aria-label="A marble quarry" className="relative h-[440px] overflow-hidden bg-night text-white sm:h-[560px]">
          <img
            src={quarry(1800)}
            srcSet={`${quarry(900)} 900w, ${quarry(1800)} 1800w, ${quarry(2600)} 2600w`}
            sizes="100vw"
            alt="Terraced white marble quarry with cut blocks and a pool of green water"
            loading="lazy"
            className="parallax-img absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/0" aria-hidden />
          <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-end px-5 pb-12 sm:px-8 sm:pb-16">
            <h2 className="cond max-w-[18ch] text-[2.6rem] sm:text-[4rem]">For quarries, gang-saw units and depots across Rajasthan.</h2>
          </div>
        </section>

        <section id="how" className="scroll-mt-6 bg-surface">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-16">
              <h2 className="cond text-[2.6rem] sm:text-[3.6rem]">Follow one block from the mine to the depot.</h2>
              <p className="max-w-[40ch] text-lg text-ink-2">Three short videos in Hindi, one for each step.</p>
            </div>
            <div className="mt-12"><HowVideos /></div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-7xl scroll-mt-6 px-5 py-20 sm:px-8 lg:py-28">
          <h2 className="cond max-w-[16ch] text-[2.6rem] sm:text-[3.6rem]">Made for the way stone is bought, cut and sold.</h2>
          <dl className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([t, s], i) => (
              <div key={t}>
                <div className="mb-5 h-2 rounded-full" style={{ backgroundImage: "var(--stone-tex)", backgroundSize: "1200px 600px", backgroundPosition: `${-i * 190}px ${-60 - i * 70}px` }} aria-hidden />
                <dt className="text-[1.08rem] font-semibold">{t}</dt>
                <dd className="mt-2 text-ink-2">{s}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="relative bg-night text-night-ink" style={{ backgroundImage: `linear-gradient(rgba(10,11,11,0.55), rgba(10,11,11,0.55)), ${stoneTexture("galaxy")}`, backgroundSize: "auto, 1200px 600px" }}>
          <div id="demo" className="mx-auto grid max-w-7xl scroll-mt-6 gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:items-center lg:gap-16 lg:py-24">
            <div>
              <h2 className="cond text-[2.6rem] sm:text-[3.6rem]">See it running on your own mine, unit or depot.</h2>
              <p className="mt-5 max-w-[40ch] text-lg text-night-ink/70">Pricing depends on how many mines, units and depots you run. Book a demo and we will send you a quote.</p>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.95rem] text-night-ink/70">
                <span>Prefer to talk now?</span>
                <a href={waLink("Hi, I'd like a demo of Sankhya OS for my stone business.")} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-night-ink underline-offset-4 hover:underline"><MessageCircle size={15} />WhatsApp</a>
                <a href={`tel:+${SALES.whatsapp}`} className="num inline-flex items-center gap-1.5 text-night-ink underline-offset-4 hover:underline"><Phone size={15} />{SALES.phoneLabel}</a>
              </div>
            </div>
            <div className="text-ink"><QuoteForm kind="demo" /></div>
          </div>
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/10 px-5 py-8 text-sm text-night-ink/60 sm:px-8">
            <span className="font-semibold text-night-ink">Sankhya OS</span>
            <span>Software for natural stone businesses</span>
            <span>Photograph: Unsplash</span>
            <Link href="/pricing" className="hover:text-night-ink sm:ml-auto">Pricing</Link>
            <Link href="/contact" className="hover:text-night-ink">Contact</Link>
            <Link href="/stone" className="hover:text-night-ink">Sign in</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
