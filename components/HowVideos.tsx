"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronDown, Play } from "lucide-react";
import { HOW_UNITS, HOW_VIDEOS, clipsFor, type HowUnit, type HowVideo } from "@/lib/howvideos";

/** The pen drive app is built without the videos (desktop/pack.mjs leaves them out to keep the download small). */
export const HAS_VIDEOS = !process.env.NEXT_PUBLIC_K360_DESKTOP;

/** Rows shown on a phone before "Show all clips". */
const FEW = 6;

type Props = {
  /** The business the list opens on. */ unit?: HowUnit;
  /** A clip asked for from elsewhere (a guide below the player). `n` goes up with each click, so the same clip can be asked for twice. */ ask?: { key: string; n: number };
  /** In the app: what the Open button says and does for a clip. Null hides it. */ open?: (v: HowVideo, unit: HowUnit) => { firm?: string; go: () => void } | null;
};

/** Short clips by business (mine → manufacturing unit → depot), each tagged with the section it shows. */
export default function HowVideos(props: Props) {
  return HAS_VIDEOS ? <Player {...props} /> : null;
}

/** "Inventory › Blocks", each part translated on its own. */
export function SectionTag({ parts, className = "" }: { parts: string[]; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      {parts.map((p, i) => <span key={p} className="inline-flex items-center gap-1">{i > 0 && <span aria-hidden="true" className="opacity-60">›</span>}<span>{p}</span></span>)}
    </span>
  );
}

function Player({ unit: first = "mine", ask, open }: Props) {
  const [unit, setUnit] = useState<HowUnit>(first);
  const [key, setKey] = useState(() => clipsFor(first)[0].key);
  const [started, setStarted] = useState(false);
  const [all, setAll] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const list = clipsFor(unit);
  const i = Math.max(0, list.findIndex((x) => x.key === key));
  const v = list[i];
  const next = list[i + 1];
  const act = open?.(v, unit) ?? null;

  const show = (smooth = true) => frame.current?.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "auto" });
  const tab = (u: HowUnit) => {
    if (u === unit) return;
    setUnit(u);
    setAll(false);
    // A clip shared by both businesses stays on; otherwise the first one waits, without playing.
    if (!clipsFor(u).some((x) => x.key === key)) { setKey(clipsFor(u)[0].key); setStarted(false); }
    rows.current?.scrollTo({ top: 0 });
  };
  // Picking a clip is a click, so the browser lets it start playing straight away.
  const pick = (k: string) => {
    if (k === v.key) { ref.current?.play().catch(() => {}); show(); return; }
    setStarted(true);
    setKey(k);
    show();
  };

  // The firm changed in the sidebar: open on its business.
  const [was, setWas] = useState(first);
  if (was !== first) { setWas(first); if (first !== unit) { setUnit(first); setKey(clipsFor(first)[0].key); setStarted(false); setAll(false); } }

  // Asked for from a guide: show it under a business it belongs to, and play.
  const [asked, setAsked] = useState(0);
  if (ask && ask.n !== asked) {
    setAsked(ask.n);
    const c = HOW_VIDEOS.find((x) => x.key === ask.key);
    if (c) { if (!c.units.includes(unit)) setUnit(c.units[0]); setKey(c.key); setStarted(true); }
  }
  useEffect(() => {
    if (!ask?.n) return;
    frame.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    ref.current?.play().catch(() => {});
  }, [ask?.n]);
  // Keep the playing clip in sight in the list, without moving the page.
  useEffect(() => {
    const box = rows.current, el = box?.querySelector<HTMLElement>("[aria-current]");
    if (!box || !el || box.scrollHeight <= box.clientHeight) return;
    const top = el.offsetTop - box.offsetTop;
    if (top < box.scrollTop || top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTo({ top: top - 60, behavior: "smooth" });
  }, [v.key, unit]);

  return (
    <div>
      <div className="no-bar max-w-full overflow-x-auto">
        <div role="tablist" aria-label="Videos by business" className="inline-flex gap-0.5 rounded-full bg-surface-2 p-1 sm:gap-1">
          {HOW_UNITS.map((u) => (
            <button key={u.key} type="button" role="tab" aria-selected={u.key === unit} onClick={() => tab(u.key)}
              className={`focusable min-h-10 shrink-0 whitespace-nowrap rounded-full px-2.5 text-[0.84rem] transition-colors sm:px-5 sm:text-[0.92rem] ${u.key === unit ? "bg-accent font-medium text-accent-ink" : "text-ink-2 hover:text-ink"}`}>{u.label}</button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,8fr)_minmax(0,5fr)] lg:gap-7">
        <div ref={frame} className="min-w-0 scroll-mt-20">
          <div className="overflow-hidden rounded-[22px] bg-night">
            <video
              key={v.key}
              ref={ref}
              className="block aspect-video w-full bg-night"
              src={`/videos/${v.key}.mp4`}
              poster={`/videos/${v.key}.webp`}
              controls
              playsInline
              preload={started ? "auto" : "none"}
              autoPlay={started}
              aria-label={v.title}
            />
          </div>
          <div className="mt-4 flex flex-wrap items-start gap-x-4 gap-y-3">
            <div className="min-w-0 flex-1 basis-56">
              <SectionTag parts={v.section} className="text-[0.84rem] font-medium text-accent" />
              <div className="mt-0.5 text-[1.08rem] font-semibold leading-snug tracking-tight">{v.title}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              {act && <button type="button" className="btn btn-primary btn-sm" onClick={act.go}>{act.firm ? <><span>Open in</span><span className="-ml-0.5">{act.firm}</span></> : <span>Open this section</span>}<ArrowRight size={14} /></button>}
              {next && <button type="button" className="btn btn-quiet btn-sm" onClick={() => pick(next.key)}>Next clip</button>}
            </div>
          </div>
        </div>

        {/* Beside the player the list scrolls within the player's height; on a phone the first few show, then all. */}
        <div className="relative min-w-0 lg:min-h-[26rem]">
          <div ref={rows} className="scroll-thin lg:absolute lg:inset-0 lg:overflow-y-auto lg:pr-1">
            <ol className="space-y-1">
              {list.map((x, n) => {
                const on = x.key === v.key;
                return (
                  <li key={x.key} className={n >= FEW && !all ? "max-lg:hidden" : ""}>
                    <button type="button" aria-current={on || undefined} onClick={() => pick(x.key)}
                      className={`focusable group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${on ? "bg-accent-soft" : "hover:bg-surface-2/70"}`}>
                      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors ${on ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2 group-hover:text-ink"}`}><Play size={13} fill="currentColor" strokeWidth={0} className="translate-x-px" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[0.94rem] font-medium leading-snug">{x.title}</span>
                        <SectionTag parts={x.section} className="mt-0.5 text-[0.8rem] text-ink-2" />
                      </span>
                      <span className="num shrink-0 text-[0.82rem] text-ink-2">{x.time}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {!all && list.length > FEW && <button type="button" className="btn btn-quiet btn-sm mt-2 lg:hidden" onClick={() => setAll(true)}><span>Show all clips</span><ChevronDown size={14} /></button>}
          </div>
        </div>
      </div>
    </div>
  );
}
