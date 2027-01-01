"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BadgeIndianRupee, BookOpenCheck, Boxes, Building2, Camera, ChartColumn, ClipboardCheck, Compass, Ellipsis, Factory, Gauge, HardHat, List, Package, Plus, ReceiptText, Save, ScanSearch, Scissors, Send, Settings, ShoppingCart, Slice, Store, Truck, Upload, UserCog, Users, X, type LucideIcon } from "lucide-react";
import { bizOf, dueTour, isNewUser, isWelcome, markSeen, readSeen, sayStep, sectionTour, welcomeTour, type Seen, type Tour as TourDef, type TourIcon, type TourStep } from "@/lib/stone/tour";
import type { Ctx, View } from "./StoneApp";

/** Anything on the page can open the guide of the open screen: the Quick tour button in the header, or under More on a phone. */
const OPEN_TOUR = "k360-tour";
export const openTour = () => { try { window.dispatchEvent(new Event(OPEN_TOUR)); } catch {} };

const ICONS: Record<TourIcon, LucideIcon> = {
  wave: Compass, firms: Building2, numbers: Gauge, market: Store, stock: Boxes, unit: Factory, jobwork: Scissors, trolley: Truck, stores: Package, labour: HardHat,
  buy: ShoppingCart, sale: ReceiptText, money: BadgeIndianRupee, people: Users, team: UserCog, add: Plus, list: List, upload: Upload, photo: Camera, find: ScanSearch,
  share: Send, count: ClipboardCheck, cut: Slice, chart: ChartColumn, settings: Settings, more: Ellipsis, help: Compass, tally: BookOpenCheck, save: Save,
};

type Box = { x: number; y: number; w: number; h: number };
const GAP = 12; // between the lit element, the card and the edge of the screen
const PAD = 6; // the light is a little larger than what it points at

/** The first of these elements that is on the screen's page and has a size (hidden copies for other screen sizes are passed over). */
function find(at: string[]): HTMLElement | null {
  for (const name of at) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

/** The part of the element to light: inside the screen, and never so tall that the card has no room. */
function boxOf(el: HTMLElement): Box {
  const r = el.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
  const x = Math.max(4, r.left - PAD), y = Math.max(4, r.top - PAD);
  return { x, y, w: Math.max(0, Math.min(W - 4, r.right + PAD) - x), h: Math.max(0, Math.min(H - 4, r.bottom + PAD, y + H * 0.45) - y) };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Where the card goes: beside a menu item, else below, above or beside the element, wherever it fits. */
function place(b: Box | null, w: number, h: number) {
  const W = window.innerWidth, H = window.innerHeight;
  if (!b) return { left: (W - w) / 2, top: Math.max(GAP, (H - h) / 2) };
  const fitsX = (x: number) => x >= GAP && x + w <= W - GAP, fitsY = (y: number) => y >= GAP && y + h <= H - GAP;
  const alongX = clamp(b.x + b.w / 2 > W / 2 ? b.x + b.w - w : b.x, GAP, W - w - GAP), alongY = clamp(b.y, GAP, Math.max(GAP, H - h - GAP));
  const right = { left: b.x + b.w + GAP, top: alongY }, left = { left: b.x - GAP - w, top: alongY };
  const below = { left: alongX, top: b.y + b.h + GAP }, above = { left: alongX, top: b.y - GAP - h };
  if (b.x < 40 && b.w < 320 && fitsX(right.left)) return right; // the menu
  if (fitsY(below.top)) return below;
  if (fitsY(above.top)) return above;
  if (fitsX(right.left)) return right;
  if (fitsX(left.left)) return left;
  return { left: alongX, top: H - h - GAP };
}

/** A form, a panel or a question is open: a guide never opens over it by itself. */
const busy = () => !!document.querySelector("[role=dialog], [role=alertdialog], .form-foot, [data-form-page]");

/**
 * The quick tour. A new person gets the welcome of their business on the dashboard, then a short guide the first time
 * they open each section. Everyone can open the guide of a screen again from Quick tour. What was seen is kept on this
 * device, per person. The texts are in lib/stone/tour.ts.
 */
export default function Tour({ ctx, view, sub, menu, phone, shared }: { ctx: Ctx; view: View; sub: string; menu: string[]; phone: boolean; /** The demo account we hand out: everyone who opens it is new. */ shared: boolean }) {
  const [run, setRun] = useState<{ tour: TourDef; steps: TourStep[]; byHand: boolean } | null>(null);
  const biz = bizOf(ctx.firm, ctx.firms, ctx.mods);
  const key = `k360-tour-${ctx.me?.id ?? ctx.mode}`;
  const fresh = shared || ctx.mode === "demo" || isNewUser(ctx.me?.createdAt ?? ctx.root.settings.startedOn);
  const costs = ctx.costs;

  const seen = useCallback((): Seen => { try { return readSeen(localStorage.getItem(key)); } catch { return readSeen(null); } }, [key]);
  const start = useCallback((tour: TourDef, byHand: boolean) => {
    const steps = tour.steps.map((s) => sayStep(s, phone, costs)).filter((s): s is TourStep => !!s && (!s.at || !!find(s.at)));
    if (!steps.some((s) => s.at)) return false; // nothing here to point at
    setRun({ tour, steps, byHand });
    return true;
  }, [phone, costs]);
  const open = useRef(run);
  open.current = run;
  const end = useCallback((finished: boolean) => {
    const r = open.current;
    if (!r) return;
    open.current = null;
    try { localStorage.setItem(key, JSON.stringify(markSeen(readSeen(localStorage.getItem(key)), r.tour.id, finished || r.byHand))); } catch {}
    setRun(null);
  }, [key]);

  // Another screen, section or firm: the guide of the old one is over.
  const here = `${view}|${sub}|${ctx.sub}|${ctx.firm?.id ?? ""}|${phone}`;
  const was = useRef(here);
  useEffect(() => { if (was.current !== here) { was.current = here; end(true); } }, [here, end]);

  // By itself, for someone new: once the screen has settled and nothing else is open.
  const menuKey = menu.join();
  useEffect(() => {
    if (!fresh) return;
    let tries = 0;
    const t = setInterval(() => {
      if (++tries > 20) return clearInterval(t);
      if (busy()) return;
      const due = dueTour(seen(), view, sub, biz, menuKey.split(","));
      if (!due || start(due, false)) clearInterval(t);
    }, 700);
    return () => clearInterval(t);
  }, [fresh, here, biz, menuKey, seen, start]); // eslint-disable-line react-hooks/exhaustive-deps

  // Asked for: the guide of this screen, or the look round where a screen has none.
  useEffect(() => {
    const ask = () => {
      const t = view === "overview" ? null : sectionTour(view, sub, biz);
      if (!t || !start(t, true)) start(welcomeTour(biz, menuKey.split(",")), true);
    };
    window.addEventListener(OPEN_TOUR, ask);
    return () => window.removeEventListener(OPEN_TOUR, ask);
  }, [view, sub, biz, menuKey, start]);

  return run ? <Cards key={run.tour.id} steps={run.steps} welcome={isWelcome(run.tour.id)} phone={phone} onEnd={end} /> : null;
}

function Cards({ steps, welcome, phone, onEnd }: { steps: TourStep[]; welcome: boolean; phone: boolean; onEnd: (finished: boolean) => void }) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [glide, setGlide] = useState(false); // the light travels between steps, but follows a scroll at once
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const s = steps[i], last = i === steps.length - 1, intro = welcome && i === 0;
  const I = ICONS[s.icon];
  const on = useCallback(() => { if (last) onEnd(true); else setI((n) => n + 1); }, [last, onEnd]);
  const back = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  // Keeps the light on the element and the card beside it, through scrolling, resizing and late loading.
  useLayoutEffect(() => {
    const el = s.at ? find(s.at) : null;
    if (s.at && !el) { on(); return; } // gone since the guide opened
    if (el) {
      const r = el.getBoundingClientRect(), H = window.innerHeight;
      if (r.top < 72 || r.bottom > H - 24) el.scrollIntoView({ block: r.height > H * 0.5 ? "start" : "center", inline: "nearest" });
    }
    let raf = 0, before = "";
    const tick = () => {
      const b = el?.isConnected ? boxOf(el) : null;
      const c = card.current;
      if (c) {
        const p = place(b, c.offsetWidth, c.offsetHeight);
        const now = JSON.stringify([b, p]);
        if (now !== before) { before = now; setBox(b); setPos(p); }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    setGlide(true);
    const t = setTimeout(() => setGlide(false), 320);
    next.current?.focus({ preventScroll: true });
    // Pressing the lit thing itself does what it always does, and ends the guide.
    const used = () => onEnd(true);
    el?.addEventListener("click", used);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); el?.removeEventListener("click", used); };
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back to where the person was typing or clicking before.
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    return () => { if (from?.isConnected && from !== document.body) from.focus({ preventScroll: true }); };
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onEnd(false);
      else if (e.key === "ArrowRight") on();
      else if (e.key === "ArrowLeft") back();
      else if (e.key === "Tab") {
        const b = [...(card.current?.querySelectorAll<HTMLElement>("button") ?? [])];
        const at = b.indexOf(document.activeElement as HTMLElement);
        b[(at + (e.shiftKey ? b.length - 1 : 1)) % b.length]?.focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [on, back, onEnd]);

  const b = box ?? { x: typeof window === "undefined" ? 0 : window.innerWidth / 2, y: typeof window === "undefined" ? 0 : window.innerHeight / 2, w: 0, h: 0 };
  return createPortal(
    <div className="tour no-print fixed inset-0 z-[80]" data-glide={glide || undefined} style={{ pointerEvents: "none" }}>
      {/* Four sides around the light keep the rest of the screen from being pressed by mistake; the lit part stays live. */}
      {[{ left: 0, right: 0, top: 0, height: b.y }, { left: 0, right: 0, top: b.y + b.h, bottom: 0 }, { left: 0, width: b.x, top: b.y, height: b.h }, { left: b.x + b.w, right: 0, top: b.y, height: b.h }]
        .map((st, n) => <div key={n} className="absolute" style={{ ...st, pointerEvents: "auto" }} aria-hidden />)}
      <div className="tour-light absolute" data-off={!box || undefined} style={{ left: b.x, top: b.y, width: b.w, height: b.h }} aria-hidden />
      <div ref={card} role="dialog" aria-labelledby="tour-title" aria-describedby="tour-text"
        className="tour-card absolute rounded-[22px] bg-surface p-4 text-ink sm:p-5"
        style={{ width: phone ? "min(26rem, calc(100vw - 24px))" : intro ? "25rem" : "21.5rem", left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden", pointerEvents: "auto" }}>
        <div className="flex items-start gap-3.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"><I size={20} strokeWidth={1.9} /></span>
          <div className="min-w-0 flex-1" aria-live="polite">
            <h2 id="tour-title" className="pr-8 pt-0.5 text-[1.05rem] font-semibold leading-snug tracking-tight">{s.title}</h2>
            <p id="tour-text" className="mt-1 text-[0.92rem] leading-relaxed text-ink-2">{s.text}</p>
          </div>
          <button type="button" onClick={() => onEnd(false)} aria-label="Close the guide" title="Close" className="focusable absolute right-2.5 top-2.5 grid h-10 w-10 place-items-center rounded-full text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"><X size={18} /></button>
        </div>
        <div className="mt-4 flex items-center gap-1.5">
          {steps.length > 1 && !intro && <span className="num text-[0.84rem] text-ink-3" translate="no">{i + 1} / {steps.length}</span>}
          <span className="ml-auto" />
          {intro ? <button type="button" onClick={() => onEnd(false)} className="btn !px-4 !py-2.5 !text-[0.9rem] hover:bg-surface-2">Not now</button>
            : i > 0 && <button type="button" onClick={back} className="btn !px-4 !py-2.5 !text-[0.9rem] hover:bg-surface-2">Back</button>}
          <button ref={next} type="button" onClick={on} className="btn btn-primary !px-5 !py-2.5 !text-[0.9rem]">{intro ? "Show me around" : last ? "Done" : "Next"}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
