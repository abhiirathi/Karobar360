// Quick tour: each business gets its own guides, every text has its Hindi, and they open by themselves only when they should.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { BIZ, MAX_CLOSED, bizOf, dueTour, isNewUser, markSeen, readSeen, sayStep, sectionTour, tourTexts, welcomeTour } from "@/lib/stone/tour";
import { kindModules } from "@/lib/stone/firms";
import HI from "@/lib/i18n/hi.json";

const MENU = ["overview", "market", "inventory", "unit", "jobout", "stores", "labour", "purchases", "sales", "ledgers", "parties", "tally", "team", "settings", "help"];
const none = readSeen(null);

describe("quick tour", () => {
  it("knows the business on the screen", () => {
    const m = kindModules("mine");
    expect(bizOf({ kind: "mine" }, [{ kind: "mine" }, { kind: "processing" }], m)).toBe("mine");
    expect(bizOf(null, [{ kind: "mine" }, { kind: "distribution" }], m)).toBe("group");
    expect(bizOf(null, [{ kind: "distribution" }], kindModules("distribution"))).toBe("depot");
    // Accounts from before firms had a kind go by their modules.
    for (const [k, b] of [["mine", "mine"], ["processing", "unit"], ["jobwork", "jobwork"], ["distribution", "depot"], ["trade", "trade"]] as const) expect(bizOf(null, [], kindModules(k))).toBe(b);
  });
  it("gives every business its own welcome, short, in the order of the menu", () => {
    const first = new Set<string>();
    for (const b of BIZ) {
      const t = welcomeTour(b, MENU);
      first.add(t.steps[0].title);
      expect(t.steps.filter((s) => !s.phoneOnly).length).toBeLessThanOrEqual(9);
      const at = t.steps.flatMap((s) => s.at ?? []).filter((a) => a.startsWith("nav-")).map((a) => MENU.indexOf(a.slice(4)));
      expect(at).toEqual([...at].sort((x, y) => x - y));
    }
    expect(first.size).toBe(BIZ.length);
  });
  it("shows someone with few sections the ones they have", () => {
    const t = welcomeTour("unit", ["overview", "labour", "help"]);
    expect(t.steps.some((s) => s.at?.includes("nav-labour"))).toBe(true);
  });
  it("has Hindi for every text", () => {
    expect(tourTexts().filter((x) => !(x in (HI.exact as Record<string, string>)))).toEqual([]);
  });
  it("points only at things the screens mark", () => {
    const dir = path.resolve(__dirname, "../components/stone");
    const src = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
    const views: [string, string][] = [["inventory", "blocks"], ["inventory", "slabs"], ["inventory", "gallery"], ["inventory", "find"], ["inventory", "cutplan"], ["unit", "floor"], ["unit", "efficiency"], ["unit", "jobwork"], ["jobout", ""], ["trolley", ""], ["stores", ""], ["labour", ""], ["purchases", ""], ["sales", ""], ["ledgers", "customer"], ["ledgers", "supplier"], ["parties", "customer"], ["tally", ""], ["team", ""], ["settings", "company"]];
    for (const b of BIZ) for (const t of [welcomeTour(b, MENU), ...views.map(([v, s]) => sectionTour(v, s, b)!)]) {
      expect(t.steps.length).toBeGreaterThan(0);
      for (const s of t.steps) for (const a of s.at ?? []) if (!a.startsWith("nav-")) expect(src.includes(`data-tour="${a}"`) || src.includes(`tour="${a}"`) || src.includes(`"${a}" : undefined`), a).toBe(true);
    }
  });
  it("opens by itself once, the welcome first", () => {
    expect(dueTour(none, "inventory", "blocks", "mine", MENU)).toBeNull();
    const w = dueTour(none, "overview", "", "mine", MENU)!;
    expect(w.id).toBe("welcome:mine");
    const seen = markSeen(none, w.id, true);
    expect(dueTour(seen, "overview", "", "mine", MENU)).toBeNull();
    expect(dueTour(seen, "inventory", "blocks", "mine", MENU)?.id).toBe("blocks:mine");
    // The welcome of the next firm leaves out what is the same everywhere.
    const second = dueTour(seen, "overview", "", "depot", MENU)!;
    expect(second.steps.some((s) => s.common)).toBe(false);
  });
  it("stops opening by itself after two are shut half way", () => {
    let s = none;
    for (let i = 0; i < MAX_CLOSED; i++) s = markSeen(s, `x${i}`, false);
    expect(dueTour(s, "overview", "", "mine", MENU)).toBeNull();
    expect(markSeen(markSeen(none, "a", false), "b", true).closed).toBe(0);
  });
  it("is for new people, and survives a broken record", () => {
    const now = Date.parse("2027-01-02T00:00:00Z");
    expect(isNewUser("2026-12-20T00:00:00Z", now)).toBe(true);
    expect(isNewUser("2026-11-20T00:00:00Z", now)).toBe(false);
    expect(readSeen("{oops")).toEqual({ done: [], closed: 0 });
  });
  it("says it for a phone and without costs", () => {
    const imp = welcomeTour("trade", MENU).steps.find((s) => s.at?.includes("nav-purchases"))!;
    expect(sayStep(imp, false, false)!.text).toBe(imp.noCost);
    const lots = sectionTour("inventory", "blocks", "unit")!.steps.find((s) => s.at?.includes("add-lots"))!;
    expect(sayStep(lots, true, true)).toBeNull();
  });
});
