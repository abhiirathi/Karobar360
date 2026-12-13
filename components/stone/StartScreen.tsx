"use client";
import { useEffect, useState } from "react";
import { versionLabel } from "@/lib/build";

/**
 * The start screen of the web and installed app, the same as the pen drive's (desktop/core.js): the window in the
 * app's indigo, the logo bars and name, a moving bar, how long it has been, and short tips. It fades in after a
 * moment, so a fast load never flashes it. The version shows at the top right, as on the pen drive's.
 */
const TIPS = [
  "New sale and New purchase are one click away on the Dashboard.",
  "Search any block, lot, invoice or party from the box at the top left.",
  "Ledgers: Record receipt or Record payment straight from any party.",
  "Masters: bring in customers, suppliers and more with Import from Excel.",
  "Add your inventory managers, sales team and munim by email from the Team page.",
  "Your free trial shows the days left at the top of the Dashboard.",
];

const CSS = `
.ss{position:fixed;inset:0;z-index:60;color:#fff;overflow:hidden;user-select:none;font-family:inherit;
  background:radial-gradient(1200px 760px at 18% 8%,#2e3a8f 0%,#1b2350 52%,#111735 100%);animation:ss-in .35s ease-out .25s both}
.ss-wrap{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;text-align:center;padding:24px}
.ss-logo{display:flex;align-items:flex-end;gap:12px;height:96px}
.ss-bar{display:block;width:30px;border-radius:8px;background:#fff;transform-origin:bottom;animation:ss-rise 1.8s ease-in-out infinite}
.ss-b1{height:50px;opacity:.95}.ss-b2{height:74px;opacity:.75;animation-delay:.18s}.ss-b3{height:96px;background:#818cf8;animation-delay:.36s}
.ss h1{font-size:clamp(40px,6vw,80px);line-height:1;margin:0;letter-spacing:-.025em;font-weight:700}
.ss-tag{margin-top:12px;font-size:clamp(17px,2vw,24px);color:#c9cdf6}
.ss-track{width:min(560px,82vw);height:10px;border-radius:99px;background:rgba(255,255,255,.14);overflow:hidden}
.ss-fill{height:100%;width:34%;border-radius:99px;background:linear-gradient(90deg,#818cf8,#fff);animation:ss-slide 1.5s ease-in-out infinite}
.ss-status{font-size:clamp(19px,2.2vw,28px);font-weight:600}
.ss-sub{margin-top:8px;font-size:clamp(15px,1.5vw,18px);color:#c9cdf6;min-height:26px;max-width:720px}
.ss-ver{position:absolute;top:18px;right:26px;font-size:15px;color:#8f97d8;font-variant-numeric:tabular-nums}
.ss-tip{position:absolute;left:0;right:0;bottom:40px;padding:0 24px;text-align:center;font-size:clamp(15px,1.5vw,19px);color:#aab1ec;transition:opacity .5s}
@keyframes ss-in{from{opacity:0}to{opacity:1}}
@keyframes ss-rise{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.78)}}
@keyframes ss-slide{0%{transform:translateX(-110%)}100%{transform:translateX(310%)}}
@media (prefers-reduced-motion:reduce){.ss-bar,.ss-fill{animation:none}}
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
        <div className="ss-logo" aria-hidden="true"><span className="ss-bar ss-b1" /><span className="ss-bar ss-b2" /><span className="ss-bar ss-b3" /></div>
        <div><h1>Sankhya OS</h1><div className="ss-tag">Your stone business, in one place</div></div>
        <div className="ss-track" aria-hidden="true"><div className="ss-fill" /></div>
        <div><div className="ss-status">{status}</div><div className="ss-sub">{sub || " "}</div></div>
      </div>
      <div className="ss-tip" style={{ opacity: shown ? 1 : 0 }}>Tip: {TIPS[tip]}</div>
    </div>
  );
}
