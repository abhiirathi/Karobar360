// Who can see and change what: enforced on the server for every read and save.
import { describe, expect, it } from "vitest";
import { ALL_SECTIONS, AREAS, clampPerms, permsOf, sectionAccess, type Perms } from "@/lib/stone/perm";

describe("permissions", () => {
  it("the owner can read and write every section", () => {
    const { read, write } = sectionAccess(permsOf({ isOwner: true, perms: { areas: {}, costs: false, team: false } }));
    for (const s of ALL_SECTIONS) expect(read.has(s)).toBe(true);
    // Figures from Tally arrive from the Tally connector, never from the app.
    for (const s of ALL_SECTIONS.filter((x) => x !== "tally")) expect(write.has(s)).toBe(true);
    expect(write.has("tally")).toBe(false);
  });
  it("no access gives only settings to read and nothing to write", () => {
    const { read, write } = sectionAccess(permsOf({ isOwner: false, perms: { areas: {}, costs: false, team: false } }));
    expect([...read].sort()).toEqual(["settings", "tallyCfg"]);
    expect(write.size).toBe(0);
  });
  it("view-only never writes", () => {
    const areas = Object.fromEntries(AREAS.map((a) => [a.key, "view"])) as Perms["areas"];
    expect(sectionAccess({ areas, costs: true, team: false }).write.size).toBe(0);
  });
  it("sales edit can write sales (and mark stock sold) but not labour, stores or settings", () => {
    const { write } = sectionAccess({ areas: { sales: "edit" }, costs: false, team: false });
    expect(write.has("sales")).toBe(true);
    expect(write.has("lots")).toBe(true);
    for (const s of ["labour", "stores", "settings", "parties", "mineCosts"] as const) expect(write.has(s)).toBe(false);
  });
  it("a signed-out person has nothing", () => {
    expect(permsOf(null)).toEqual({ areas: {}, costs: false, team: false });
  });
});

describe("a manager cannot hand out more than they have", () => {
  const manager: Perms = { areas: { sales: "edit", stock: "view" }, costs: false, team: true, firms: ["f1"] };
  it("caps each area at the manager's own level", () => {
    const got = clampPerms(manager, false, { areas: { sales: "edit", stock: "edit", blocks: "edit" }, costs: true, team: true });
    expect(got.areas.sales).toBe("edit");
    expect(got.areas.stock).toBe("view");
    expect(got.areas.blocks).toBe("none");
    expect(got.costs).toBe(false);
    expect(got.team).toBe(false);
    expect(got.firms).toEqual(["f1"]);
  });
  it("only the owner can let others manage the team", () => {
    const owner = permsOf({ isOwner: true, perms: { areas: {}, costs: true, team: true } });
    expect(clampPerms(owner, true, { areas: {}, costs: true, team: true }).team).toBe(true);
  });
});
