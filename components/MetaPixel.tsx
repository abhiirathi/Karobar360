"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { PIXEL_ID, pixelAllowed, track } from "@/lib/track";

/**
 * Meta Pixel for the ads. Loads only when NEXT_PUBLIC_META_PIXEL_ID is set, and never in the pen drive edition or
 * /admin. Sends PageView on every page change, ViewContent when the demo opens, and Contact when a WhatsApp or call
 * link is tapped anywhere. Lead and StartTrial are sent from the sign-up screens (components/stone/Auth.tsx).
 */
export default function MetaPixel() {
  const path = usePathname() || "/";
  const started = useRef(false);

  useEffect(() => {
    if (!pixelAllowed(path)) return;
    if (!started.current) {
      started.current = true;
      // Meta's standard loader, unchanged apart from formatting.
      /* eslint-disable */
      (function (f: any, b: Document, e: string, v: string) {
        if (f.fbq) return;
        const n: any = (f.fbq = function (...a: unknown[]) { n.callMethod ? n.callMethod.apply(n, a) : n.queue.push(a); });
        if (!f._fbq) f._fbq = n;
        n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
        const t = b.createElement(e) as HTMLScriptElement; t.async = true; t.src = v;
        const s = b.getElementsByTagName(e)[0]; s.parentNode!.insertBefore(t, s);
      })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
      /* eslint-enable */
      window.fbq?.("init", PIXEL_ID);
    }
    window.fbq?.("track", "PageView");
    if (path === "/stone/demo") track("ViewContent", { content_name: "Demo", content_category: "Stone" });
  }, [path]);

  // WhatsApp and phone links anywhere on the site count as Contact.
  useEffect(() => {
    if (!pixelAllowed(path)) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      const href = a?.getAttribute("href") || "";
      if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href)) track("Contact", { content_name: "WhatsApp" });
      else if (href.startsWith("tel:")) track("Contact", { content_name: "Call" });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [path]);

  return null;
}
