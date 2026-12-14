import { describe, expect, test } from "vitest";
import { seed } from "@/lib/stone/seed";
import { LOW_PCT, machinesOf, maxSqftOf } from "@/lib/stone/machines";
import type { SawRun } from "@/lib/stone/types";

describe("machine output", () => {
  test("flags the saw whose recent blocks gave less slab per tonne", () => {
    const ms = machinesOf(seed());
    const g1 = ms.find((m) => m.name === "Gang saw 1")!;
    const g2 = ms.find((m) => m.name === "Gang saw 2")!;
    expect(g2.recent).toBeLessThan(LOW_PCT);
    expect(g2.lowRuns).toBeGreaterThan(0);
    expect(g2.lostSqft).toBeGreaterThan(0);
    expect(g1.recent).toBeGreaterThanOrEqual(LOW_PCT);
  });
  test("a run is judged only against enough runs of the same quality", () => {
    const ms = machinesOf(seed());
    const wire = ms.find((m) => m.name === "Multi-wire saw")!;
    expect(wire.runs.every((r) => r.normal === 0 && !r.low)).toBe(true);
  });
  test("the most a block can give: full slabs, blade width counted", () => {
    // 300 × 180 × 160 cm at 20 mm with a 5 mm blade: 72 slabs of 3.0 × 1.6 m = 345.6 m²
    expect(maxSqftOf(300, 180, 160, 20, 5)).toBeCloseTo(345.6 * 10.7639, 0);
    expect(maxSqftOf(300, 180, 160, 20, 10)).toBeLessThan(maxSqftOf(300, 180, 160, 20, 5));
    expect(maxSqftOf(0, 180, 160, 20, 5)).toBe(0);
  });
  test("a run typed in is measured at once: efficiency from the block size, normal from the owner's target", () => {
    const db = seed();
    const run: SawRun = { id: "r1", date: "2026-12-10", machine: "Gang saw 9", blockNo: "T-1", variety: "Test White", l: 300, w: 180, h: 160, tonnes: 23.3, thicknessMm: 20, slabs: 60, slabL: 290, slabW: 150, sqft: 2810, brokenSqft: 0 };
    db.sawRuns = [run];
    db.settings.machineInfo = { "Gang saw 9": { target: 140 } };
    const m = machinesOf(db).find((x) => x.name === "Gang saw 9")!;
    const r = m.runs[0];
    expect(r.entry).toBe(true);
    expect(r.recovery).toBeCloseTo((2810 / (345.6 * 10.7639)) * 100, 0);
    expect(r.normal).toBe(140);
    expect(r.low).toBe(true); // 2810 / 23.3 ≈ 121 sq ft/t, under 92% of 140
    expect(m.recovery).toBeCloseTo(r.recovery, 5);
  });
  test("a machine with only a target still shows, with no runs", () => {
    const db = seed();
    db.settings.machineInfo = { "Block cutter 2": { target: 100 } };
    expect(machinesOf(db).some((m) => m.name === "Block cutter 2" && m.runs.length === 0)).toBe(true);
  });
});
