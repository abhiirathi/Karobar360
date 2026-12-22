// An alert on this phone or computer when a buyer writes, while SankhyaOS is open in any tab or as the installed app.
// Asked for with one press; needs nothing set up. Kept per device.
import { leadAlert } from "./alert";
import type { Lead } from "./types";

const KEY = "sankhya.market.alerts";
export const canAlert = () => typeof window !== "undefined" && "Notification" in window;
export const alertsOn = () => { try { return canAlert() && Notification.permission === "granted" && localStorage.getItem(KEY) === "1"; } catch { return false; } };
export async function setAlerts(on: boolean): Promise<boolean> {
  try {
    if (on && Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") return false;
    localStorage.setItem(KEY, on ? "1" : "0");
    return on;
  } catch { return false; }
}
export async function alertLead(company: string, l: Lead) {
  const a = leadAlert(company, l, document.documentElement.lang === "hi" ? "hi" : "en"), url = `/marketplace/manage?t=leads${l.firm ? `&firm=${l.firm}` : ""}`;
  // The same tag in every open tab, so one enquiry is one alert.
  const o = { body: `${a.wants}\n${a.phone}`, icon: "/icons/192.png", tag: `lead-${l.id}`, data: { url } };
  try {
    const sw = await navigator.serviceWorker?.getRegistration();
    if (sw) { await sw.showNotification(a.buyer, o); return; }
    const n = new Notification(a.buyer, o); n.onclick = () => { window.focus(); window.open(url, "_blank"); n.close(); };
  } catch {}
}
