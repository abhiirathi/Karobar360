import { describe, expect, it } from "vitest";
import { DEMO_LOGIN, isDemo } from "@/lib/demo";
import { forDemo, isDemoRow, type InstallRow } from "@/lib/server/license";
import { stateOf, usable, type LicenseInfo } from "@/lib/license";
import type { Me } from "@/lib/stone/perm";

const ended: LicenseInfo = { id: "i", kind: "web", company: "X", trialEnds: "2026-01-01T00:00:00Z", until: null, status: "active", refCode: "SOS-ABCDEF" };
const me = (login: string) => ({ login }) as Me;

describe("shared demo account", () => {
  it("never locks and carries no referral code", () => {
    const i = forDemo(me(DEMO_LOGIN), ended);
    expect(usable(stateOf(i))).toBe(true);
    expect(i.refCode).toBeNull();
  });
  it("changes nothing for anyone else", () => {
    expect(forDemo(me("owner@stone.in"), ended)).toEqual(ended);
    expect(usable(stateOf(forDemo(me("owner@stone.in"), ended)))).toBe(false);
    expect(isDemo(me("owner@stone.in"))).toBe(false);
  });
  it("is left out of the daily messages", () => {
    expect(isDemoRow({ email: DEMO_LOGIN } as InstallRow)).toBe(true);
    expect(isDemoRow({ email: "owner@stone.in" } as InstallRow)).toBe(false);
  });
});
