// Use of a company account on the web: several browsers are added up, and the same days sent again never count twice.
import { describe, expect, it } from "vitest";
import { addWebUsage, cleanUsage, screenKey, summarize, totalUsage, type UsageLog } from "@/lib/usage";

const now = new Date("2026-12-16T13:00:00Z");
const log = (d: UsageLog["d"]): UsageLog => ({ v: 1, d });
const T = "2026-12-16";

describe("web usage", () => {
  it("adds up people working at the same time, and counts a repeat only once", () => {
    let u = addWebUsage(null, "browseraaa", log({ [T]: { o: 1, m: 30, s: { sales: 30 } } }), now);
    u = addWebUsage(u, "browserbbb", log({ [T]: { o: 2, m: 20, s: { sales: 5, "inventory/slabs": 15 } } }), now);
    u = addWebUsage(u, "browseraaa", log({ [T]: { o: 1, m: 30, s: { sales: 30 } } }), now); // sent again
    u = addWebUsage(u, "browseraaa", log({ [T]: { o: 1, m: 31, s: { sales: 31 } } }), now); // one minute more
    expect(totalUsage(u)!.d[T]).toEqual({ o: 3, m: 51, s: { sales: 36, "inventory/slabs": 15 } });
    expect(summarize(totalUsage(u), 30, now)).toMatchObject({ daysUsed: 1, minutes: 51, opens: 3, lastDay: T });
  });
  it("keeps the totals when old days are folded together", () => {
    let u = addWebUsage(null, "browseraaa", log({ [T]: { o: 1, m: 900, s: { sales: 900 } } }), now);
    u = addWebUsage(u, "browserbbb", log({ [T]: { o: 1, m: 900, s: { sales: 900 } } }), now);
    const later = new Date("2027-01-10T13:00:00Z");
    for (let i = 0; i < 3; i++) u = addWebUsage(u, "browserccc", log({ "2027-01-10": { o: 1, m: 5 } }), later);
    expect(Object.keys(u.by!)).toEqual(["browserccc"]);
    expect(totalUsage(u)!.d[T]).toEqual({ o: 2, m: 1800, s: { sales: 1800 } });
    expect(totalUsage(u)!.d["2027-01-10"].m).toBe(5);
  });
  it("ignores days outside the last week", () => {
    const u = addWebUsage(null, "browseraaa", log({ "2026-11-01": { o: 1, m: 5 }, "2027-03-01": { o: 1, m: 5 }, [T]: { o: 1, m: 5 } }), now);
    expect(Object.keys(totalUsage(u)!.d)).toEqual([T]);
  });
  it("leaves a pen drive's log as it was", () => {
    const d = cleanUsage({ d: { [T]: { o: 2, m: 40, s: { purchases: 40 } } } })!;
    expect(totalUsage(d)).toEqual(d);
    expect(totalUsage(null)).toBeNull();
  });
  it("names the screen, not the record open on it", () => {
    expect(screenKey("inventory", "lots:ab12")).toBe("inventory/lots");
    expect(screenKey("inventory", "slabs:open:x9")).toBe("inventory/slabs");
    expect(screenKey(null, null)).toBe("overview");
  });
});
