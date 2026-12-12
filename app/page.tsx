import Link from "next/link";
import { MessageCircle } from "lucide-react";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import TrustedBy from "@/components/TrustedBy";
import InstallApp from "@/components/InstallApp";
import HowVideos from "@/components/HowVideos";
import BlockLabel from "@/components/BlockLabel";
import { ContactButtons } from "@/components/Pricing";
import { waLink } from "@/lib/contact";

const d = (ms: number) => ({ ["--d" as string]: `${ms}ms` }) as React.CSSProperties;

// Hero photograph: Unsplash (free licence), credited in the footer.
const quarry = (w: number) => `https://images.unsplash.com/photo-1551458601-14e8150ece4b?auto=format&fit=crop&w=${w}&q=74`;

const FEATURES = [
  ["Block register", "Buy by tonne or CBM with royalty, e-Rawanna and freight. Gate weighment flags any block more than 5% off the supplier’s weight."],
  ["Real cost per sq ft", "Sawing, polishing, power and broken slabs are spread over each lot, so you know the true cost before you quote a rate."],
  ["A QR label on every block", "Scan at the gate, yard or saw to open the block and update it. Any block can be traced from the quarry to the invoice."],
  ["Slab stock and GST bills", "Slab-by-slab stock by lot and grade, GST invoices, e-invoice and e-way bill files, and export to Tally."],
  ["Imported blocks", "Italian and Turkish blocks with FOB or CIF terms, customs and landed cost per CBM."],
  ["Works on a pen drive", "Run it offline on your own computer, with the data kept on the drive, or online from any phone."],
];

export default function Home() {
  return (
    <div className="site min-h-screen">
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
        <section className="mx-auto max-w-7xl px-5 pt-8 sm:px-8 lg:pt-14">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:items-end lg:gap-14">
            <h1 className="cond enter text-[3.3rem] sm:text-[5rem] lg:text-[6.2rem]" style={d(0)}>
              Marble, granite and sandstone, tracked from quarry to invoice.
            </h1>
            <div className="enter lg:pb-2" style={d(90)}>
              <p className="max-w-[44ch] text-[1.08rem] leading-relaxed text-ink-2 sm:text-lg">
                Count every block at the mine, cost every slab at the saw and bill every sale from the depot. In Hindi and English, online or on a pen drive.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a href={waLink("Hi, I'd like a demo of Sankhya OS for my stone business.")} target="_blank" rel="noreferrer" className="btn btn-primary !px-5 !py-3 text-base">
                  <MessageCircle size={18} />Book a demo on WhatsApp
                </a>
                <InstallApp className="!px-5 !py-3 text-base" />
              </div>
            </div>
          </div>

          <figure className="enter relative mt-12 sm:mb-10 lg:mt-16" style={d(180)}>
            <img
              src={quarry(1800)}
              srcSet={`${quarry(900)} 900w, ${quarry(1800)} 1800w, ${quarry(2600)} 2600w`}
              sizes="(min-width: 1280px) 1216px, 100vw"
              alt="Terraced white marble quarry with cut blocks and a pool of green water"
              className="aspect-[4/3] w-full rounded-[18px] bg-surface-3 object-cover sm:aspect-[21/9]"
              fetchPriority="high"
            />
            <div className="-mt-20 flex justify-end pr-3 sm:absolute sm:bottom-0 sm:right-8 sm:mt-0 sm:translate-y-1/3 sm:pr-0">
              <BlockLabel className="-rotate-[1.5deg]" />
            </div>
            <figcaption className="mt-4 max-w-[34ch] text-[0.9rem] text-ink-3 sm:mt-5">
              The label Sankhya OS prints for each block. Scan it with any phone camera to open the sample company.
            </figcaption>
          </figure>
        </section>

        <TrustedBy />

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
            {FEATURES.map(([t, s]) => (
              <div key={t} className="border-t border-surface-3 pt-5">
                <dt className="text-[1.08rem] font-semibold">{t}</dt>
                <dd className="mt-2 text-ink-2">{s}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="bg-night text-night-ink">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-16 lg:py-24">
            <h2 className="cond text-[2.6rem] sm:text-[3.6rem]">Pricing depends on how many mines, units and depots you run.</h2>
            <div>
              <p className="max-w-[40ch] text-lg text-night-ink/70">Tell us what you run and we will send you a quote.</p>
              <div className="mt-6"><ContactButtons /></div>
            </div>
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
