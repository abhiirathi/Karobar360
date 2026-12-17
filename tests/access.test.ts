// What each person of the team gets, and what their save may change: the server and the pen drive both use this.
import { describe, expect, it } from "vitest";
import { driveSave, driveView, mergeFor, viewFor, type Secs } from "@/lib/stone/access";
import { blockFirm, firmOf, firmsOf, originFirm } from "@/lib/stone/firms";
import { ALL_SECTIONS, ROLES, clampPerms, level, permsOf, sectionAccess, type Perms } from "@/lib/stone/perm";
import { seed } from "@/lib/stone/seed";
import type { Payment, StoneDB } from "@/lib/stone/types";

const role = (k: string, extra: Partial<Perms> = {}): Perms => ({ ...structuredClone(ROLES.find((r) => r.key === k)!.perms), ...extra });
const db = (): StoneDB => {
  const d = structuredClone(seed());
  const pay = (id: string, dir: "in" | "out", firmId?: string) => ({ id, date: "2026-12-01", partyId: d.parties[0].id, dir, amount: 1000, firmId }) as unknown as Payment;
  d.payments = [...(d.payments ?? []), pay("pin", "in", firmsOf(d.settings)[0]?.id), pay("pout", "out", firmsOf(d.settings)[0]?.id)];
  return d;
};
const edit = (full: StoneDB, p: Perms, fn: (d: StoneDB) => void) => {
  const seen = driveView(full, p), after = structuredClone(seen);
  fn(after);
  return driveSave(full, seen, after, p);
};
const json = (x: unknown) => JSON.stringify(x);

describe("what a person sees", () => {
  it("sales: no costs anywhere, and nothing from sections they cannot open", () => {
    const v = driveView(db(), role("sales"));
    expect(v.lots.length).toBeGreaterThan(0);
    expect(v.lots.every((l) => !l.cost)).toBe(true);
    expect(v.blocks.every((b) => !b.rate && !b.royalty && !b.freight && !b.imp)).toBe(true);
    expect(v.payments!.some((p) => p.dir === "out")).toBe(false);
    expect(v.payments!.some((p) => p.id === "pin")).toBe(true);
    expect(v.labour).toEqual([]);
    expect(v.mineCosts).toEqual([]);
    expect(v.stores!.items).toEqual([]);
  });
  it("the accountant sees costs and money paid out", () => {
    const full = db(), v = driveView(full, role("accountant"));
    expect(json(v.lots)).toBe(json(full.lots));
    expect(v.payments!.some((p) => p.id === "pout")).toBe(true);
  });
  it("a person of one firm gets only that firm's records; others come as bare numbers", () => {
    const full = db(), st = full.settings, firms = firmsOf(st);
    expect(firms.length).toBeGreaterThan(1);
    for (const f of firms) {
      const v = driveView(full, role("manager", { firms: [f.id], team: false }));
      for (const s of ["sales", "payments", "mineCosts", "labour"] as const) expect((v[s] ?? []).every((r) => firmOf(r, st) === f.id)).toBe(true);
      for (const l of v.lots.filter((x) => firmOf(x, st) !== f.id)) expect([l.cost, l.sqft, l.available, l.listRate]).toEqual([0, 0, 0, 0]);
      const theirs = (b: StoneDB["blocks"][number]) => [blockFirm(full, b), firmOf(b, st), originFirm(b, st)].includes(f.id);
      for (const b of v.blocks.filter((x) => !theirs(full.blocks.find((y) => y.id === x.id)!))) { expect(b.rate).toBe(0); expect(b.supplierId).toBe(""); expect(b.photos).toEqual([]); }
      expect(v.blocks.map((b) => b.no)).toEqual(full.blocks.map((b) => b.no)); // numbers are never given twice
    }
  });
});

describe("what a save changes", () => {
  it("every section saved untouched by anyone leaves the records exactly as they were", () => {
    const full = db(), firms = firmsOf(full.settings).map((f) => f.id);
    for (const r of ROLES) for (const f of [undefined, ...firms.map((x) => [x])]) {
      const p = { ...structuredClone(r.perms), ...(f ? { firms: f } : {}) };
      const { read, write } = sectionAccess(p);
      const items = structuredClone(viewFor(full as unknown as Secs, p, read));
      for (const s of ALL_SECTIONS) if (!write.has(s)) delete items[s];
      const out = mergeFor(full as unknown as Secs, items, p);
      for (const s of Object.keys(out)) {
        const was = (full as unknown as Record<string, unknown>)[s];
        expect(out[s as keyof Secs], `${r.key} ${f ?? "all"} ${s}`).toEqual(was ?? out[s as keyof Secs]);
      }
    }
  });
  it("sales cannot change stock details, only take slabs out of it", () => {
    const full = db(), id = full.lots[0].id;
    const got = edit(full, role("sales"), (d) => { const l = d.lots[0]; l.available -= 1; l.listRate = 1; l.variety = "x"; l.cost = 5; d.lots.pop(); })!;
    const l = got.lots.find((x) => x.id === id)!;
    expect(l.available).toBe(full.lots[0].available - 1);
    expect(l.variety).toBe(full.lots[0].variety);
    expect(l.listRate).toBe(full.lots[0].listRate);
    expect(l.cost).toBe(full.lots[0].cost);
    expect(got.lots.length).toBe(full.lots.length);
  });
  it("view only is refused", () => {
    const full = db();
    expect(edit(full, role("sales"), (d) => { d.stores = { items: [{ id: "x" } as never], moves: [] }; })).toBeNull();
    expect(edit(full, { areas: { stock: "view" }, costs: true, team: false }, (d) => { d.lots[0].location = "R1"; })).toBeNull();
    expect(edit(full, role("accountant"), (d) => { d.settings.company = "x"; })).toBeNull();
  });
  it("ledgers alone only marks invoices paid", () => {
    const full = db(), p: Perms = { areas: { ledgers: "edit" }, costs: false, team: false }, s0 = full.sales[0];
    const got = edit(full, p, (d) => { d.sales[0].paid = !s0.paid; d.sales[0].customerId = "x"; d.sales[0].lines = []; d.payments!.push({ ...d.payments!.find((x) => x.id === "pin")!, id: "new" }, { ...d.payments!.find((x) => x.id === "pin")!, id: "newout", dir: "out" }); })!;
    expect(got.sales[0]).toEqual({ ...s0, paid: !s0.paid });
    expect(got.payments!.map((x) => x.id)).toEqual([...full.payments!.map((x) => x.id), "new"]); // paid out stays, hidden, and cannot be added
  });
  it("new records go to the person's own firm, and other firms' records cannot be touched or removed", () => {
    const full = db(), [a, b] = firmsOf(full.settings).map((f) => f.id);
    const p = role("sales", { firms: [b] });
    const got = edit(full, p, (d) => { const x = structuredClone(full.sales[0]); d.sales = [{ ...x, id: "n1", firmId: a }, { ...x, id: "n2", firmId: undefined }]; })!;
    expect(got.sales.filter((s) => s.id.startsWith("n")).every((s) => s.firmId === b)).toBe(true);
    const other = full.sales.filter((s) => firmOf(s, full.settings) !== b);
    for (const s of other) expect(got.sales.find((x) => x.id === s.id)).toEqual(s);
  });
  it("slabs cut or moved by someone without costs still carry their real cost", () => {
    const full = db();
    const p: Perms = { areas: { stock: "edit", processing: "edit" }, costs: false, team: false };
    const from = full.lots.find((l) => (l.slabs ?? []).filter((s) => s.status !== "sold").length > 2 && l.cost > 0)!;
    if (from) {
      const s = from.slabs!.find((x) => x.status !== "broken")!, share = Math.round((from.cost / from.sqft) * s.sqft);
      const got = edit(full, p, (d) => {
        const l = d.lots.find((x) => x.id === from.id)!;
        l.slabs = l.slabs!.filter((x) => x.id !== s.id); l.sqft -= s.sqft; l.pieces--;
        d.lots.push({ ...l, id: "moved", lotNo: "M1", slabs: [s], sqft: s.sqft, pieces: 1, available: s.sqft, cost: 0 });
      })!;
      expect(got.lots.find((l) => l.id === "moved")!.cost).toBe(share);
      expect(Math.abs(got.lots.find((l) => l.id === from.id)!.cost + share - from.cost)).toBeLessThanOrEqual(1);
    }
    const lot = full.lots.find((l) => l.blockId && l.cost > 0 && full.lots.filter((x) => x.blockId === l.blockId).length === 1)!;
    const got = edit(full, p, (d) => { d.lots = d.lots.filter((l) => l.id !== lot.id); d.lots.push({ ...lot, id: "cut", cost: 0, slabs: [{ id: "s1", no: "1", sqft: lot.sqft, status: "ok" } as never] }); })!;
    expect(got.lots.find((l) => l.id === "cut")!.cost).toBeGreaterThan(0);
  });
});

describe("ledgers as an access of its own", () => {
  it("people saved before keep what they had", () => {
    const old: Perms = { areas: { sales: "edit", blocks: "view" }, costs: true, team: false };
    expect(level(old, "ledgers")).toBe("edit");
    expect(level({ ...old, costs: false }, "ledgers")).toBe("none");
    const owner = permsOf({ isOwner: true, perms: { areas: {}, costs: true, team: true } });
    expect(clampPerms(owner, true, old).areas.ledgers).toBe("edit");
  });
});
