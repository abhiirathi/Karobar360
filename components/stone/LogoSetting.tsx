"use client";
import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import type { Ctx } from "./StoneApp";
import { Section } from "./ui";

const MAX = 110_000; // characters kept in the settings, so every save stays quick

/** The logo made small enough to live in the company settings. PNG keeps a see-through background; a heavy one becomes a JPEG on white. */
export async function readLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth) throw new Error("empty");
    const draw = (side: number, type: string, q?: number) => {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext("2d")!;
      if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL(type, q);
    };
    for (const side of [600, 420]) { const u = draw(side, "image/png"); if (u.length <= MAX) return u; }
    for (const side of [600, 420, 300]) { const u = draw(side, "image/jpeg", 0.85); if (u.length <= MAX) return u; }
    return draw(200, "image/jpeg", 0.8);
  } finally { URL.revokeObjectURL(url); }
}

/** Settings → Company: the logo printed on the PDF catalogue. Each firm of a group may have its own; without one it uses the company's. Saved at once. */
export default function LogoSetting({ ctx, canEdit }: { ctx: Ctx; canEdit: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const firm = ctx.firm;
  const own = firm ? ctx.root.settings.firms?.find((f) => f.id === firm.id)?.logo : ctx.root.settings.logo;
  const shown = own ?? ctx.root.settings.logo;
  const keep = (logo: string | undefined) => ctx.update((d) => {
    if (!firm) { d.settings.logo = logo; return; }
    const f = d.settings.firms?.find((x) => x.id === firm.id);
    if (f) f.logo = logo;
  });
  const pick = async (file?: File) => {
    if (!file) return;
    setErr(""); setBusy(true);
    try { keep(await readLogo(file)); ctx.say("Logo saved", "good"); } catch { setErr("Could not read that picture. Use a PNG or JPG file."); }
    setBusy(false);
  };
  return (
    <Section title="Logo">
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid h-20 w-40 shrink-0 place-items-center overflow-hidden rounded-xl border border-surface-2 bg-white p-2">
          {shown ? <img src={shown} alt="Company logo" className="max-h-full max-w-full object-contain" /> : <span className="text-[0.82rem] text-neutral-500">No logo yet</span>}
        </div>
        <div className="min-w-0 flex-1">
          {canEdit && <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => input.current?.click()}><ImagePlus size={15} />{own ? "Change logo" : "Upload logo"}</button>
            {own && <button type="button" className="btn btn-quiet btn-sm !text-neg" onClick={() => { keep(undefined); ctx.say("Logo removed", "good"); }}><Trash2 size={14} />Remove</button>}
          </div>}
          <p className="mt-1.5 text-[0.82rem] text-ink-3">{firm && !own && shown ? "Using the company's logo until this firm has its own." : "Printed on every page of the PDF catalogue. PNG or JPG."}</p>
          {err && <p className="mt-1 text-sm text-neg">{err}</p>}
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </div>
    </Section>
  );
}
