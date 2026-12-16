// Records how the pen drive edition is used, on the drive itself, so it is counted even with no internet.
// It lives in the window's storage, which the desktop shell writes into the drive's data folder. The log goes to
// Sankhya OS with the next online licence check (lib/license-offline.ts). Only dates, counts and screen names.

import { USAGE_KEEP_DAYS, type UsageLog } from "./usage";
import { addMinute, everyActiveMinute, usageStore } from "./usage-log";

const store = usageStore("k360-pd-usage", USAGE_KEEP_DAYS);
let opened = false;

export const usageLog = {
  /** Counts this opening, then active minutes per screen until stopped. Returns the stop function. */
  start(): () => void {
    if (typeof window === "undefined") return () => {};
    if (!opened) { opened = true; store.bump((d) => { d.o += 1; }); }
    return everyActiveMinute(() => store.bump(addMinute));
  },
  /** What goes with the next licence check; null when nothing is recorded yet. */
  payload(): UsageLog | null {
    if (typeof window === "undefined") return null;
    const log = store.read();
    return Object.keys(log.d).length ? log : null;
  },
};
