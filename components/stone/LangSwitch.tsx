"use client";
import { useEffect, useState } from "react";
import { Languages } from "lucide-react";
import { savedLang, setLang, startHindi, type Lang } from "@/lib/i18n/hindi";

/** Starts Hindi on this device when it was chosen before. Call once, high in the app. */
export function useHindi() {
  useEffect(() => { if (savedLang() === "hi") void startHindi(); }, []);
}

/** हिंदी / English: shows the other language, switches the whole app on this device. */
export function LangSwitch({ className = "" }: { className?: string }) {
  const [lang, set] = useState<Lang>("en");
  // Wherever the switch is shown, the page follows the language chosen on this device.
  useEffect(() => { const l = savedLang(); set(l); if (l === "hi") void startHindi(); }, []);
  const other: Lang = lang === "hi" ? "en" : "hi";
  return (
    <button translate="no" type="button" className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.84rem] font-medium hover:bg-surface-2 ${className}`}
      title={other === "hi" ? "हिंदी में देखें" : "Show in English"} aria-label={other === "hi" ? "Switch to Hindi" : "Switch to English"}
      onClick={() => { set(other); setLang(other); }}>
      <Languages size={15} />{other === "hi" ? "हिंदी" : "English"}
    </button>
  );
}

/** The switch in a corner, for the screens before the dashboard (sign in, set up, start). */
export function LangCorner() {
  return <div className="no-print fixed right-3 top-3 z-50 rounded-full bg-surface/90 shadow-sm backdrop-blur"><LangSwitch /></div>;
}
