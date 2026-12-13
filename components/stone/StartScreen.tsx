"use client";
import { useEffect, useState } from "react";
import { versionLabel } from "@/lib/build";

/**
 * The start screen of the web and installed app, the same as the pen drive's (desktop/core.js): the marble cube logo
 * with the name, a moving bar, how long it has been, and short tips, on the app's own ground (light or dark, as the
 * app is). The version sits at the top right. It fades in after a moment, so a fast load never flashes it.
 */
const TIPS = [
  "New sale and New purchase are one click away on the Dashboard.",
  "Search any block, lot, invoice or party from the box at the top left.",
  "Ledgers: Record receipt or Record payment straight from any party.",
  "Masters: bring in customers, suppliers and more with Import from Excel.",
  "Add your inventory managers, sales team and munim by email from the Team page.",
  "The bell at the top right holds alerts, unsaved forms and new versions.",
];

const CSS = `
.ss{position:fixed;inset:0;z-index:60;color:var(--ink);overflow:hidden;user-select:none;font-family:inherit;
  background:radial-gradient(1100px 720px at 50% 30%,var(--surface) 0%,var(--ground) 70%);animation:ss-in .35s ease-out .25s both}
.ss-wrap{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px;text-align:center;padding:24px}
.ss-mark{width:clamp(120px,14vw,168px);height:auto;filter:drop-shadow(0 18px 28px rgba(13,107,78,.22));animation:ss-float 2.8s ease-in-out infinite}
.ss h1{font-size:clamp(40px,6vw,76px);line-height:1;margin:0;letter-spacing:-.025em;font-weight:700}
.ss-tag{margin-top:12px;font-size:clamp(17px,2vw,22px);color:var(--ink-2)}
.ss-track{width:min(520px,82vw);height:8px;border-radius:99px;background:var(--surface-2);overflow:hidden}
.ss-fill{height:100%;width:34%;border-radius:99px;background:linear-gradient(90deg,var(--accent),color-mix(in srgb,var(--accent) 45%,var(--surface)));animation:ss-slide 1.5s ease-in-out infinite}
.ss-status{font-size:clamp(18px,2vw,24px);font-weight:600}
.ss-sub{margin-top:8px;font-size:clamp(15px,1.5vw,17px);color:var(--ink-2);min-height:26px;max-width:720px}
.ss-ver{position:absolute;top:18px;right:26px;font-size:14px;color:var(--ink-3);font-variant-numeric:tabular-nums}
.ss-tip{position:absolute;left:0;right:0;bottom:40px;padding:0 24px;text-align:center;font-size:clamp(14px,1.4vw,17px);color:var(--ink-3);transition:opacity .5s}
@keyframes ss-in{from{opacity:0}to{opacity:1}}
@keyframes ss-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@keyframes ss-slide{0%{transform:translateX(-110%)}100%{transform:translateX(310%)}}
@media (prefers-reduced-motion:reduce){.ss-mark,.ss-fill{animation:none}}
`;

export default function StartScreen({ status = "Starting Sankhya OS…" }: { status?: string }) {
  const [s, setS] = useState(0);
  const [tip, setTip] = useState(0);
  const [shown, setShown] = useState(true);
  // The web build's number, or the pen drive app's own (1.1.x) when running there; read after mount so the page matches the server's.
  const [ver, setVer] = useState(versionLabel());
  useEffect(() => {
    const t0 = Date.now();
    const d = window.k360Desktop?.version;
    if (d) setVer(d);
    setTip(Math.floor(Math.random() * TIPS.length));
    const a = setInterval(() => setS(Math.round((Date.now() - t0) / 1000)), 1000);
    const b = setInterval(() => { setShown(false); setTimeout(() => { setTip((i) => (i + 1) % TIPS.length); setShown(true); }, 500); }, 5000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);
  const sub = s < 6 ? "" : s < 25 ? `Opening your records… ${s} s` : `This is taking longer than usual (${s} s). Check the internet connection.`;
  return (
    <div className="ss" role="status" aria-live="polite">
      <style>{CSS}</style>
      {ver && ver !== "—" && <div className="ss-ver">Version {ver}</div>}
      <div className="ss-wrap">
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain img shows at once, before the image optimiser answers */}
        <img className="ss-mark" src="/brand/sankhyaos-mark.png" width={341} height={271} alt="" aria-hidden="true" />
        <div><h1>Sankhya OS</h1><div className="ss-tag">Your stone business, in one place</div></div>
        <div className="ss-track" aria-hidden="true"><div className="ss-fill" /></div>
        <div><div className="ss-status">{status}</div><div className="ss-sub">{sub || " "}</div></div>
      </div>
      <div className="ss-tip" style={{ opacity: shown ? 1 : 0 }}>Tip: {TIPS[tip]}</div>
    </div>
  );
}
