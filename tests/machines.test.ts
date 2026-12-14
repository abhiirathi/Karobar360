import { describe, expect, test } from "vitest";
import { seed } from "@/lib/stone/seed";
import { LOW_PCT, machinesOf } from "@/lib/stone/machines";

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
});
