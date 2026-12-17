// Sizes typed in inches or feet are saved in cm and must come back exactly as typed.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cmTo, numText, sizeText, toCm } from "@/components/stone/ui";

describe("sizes", () => {
  it("every whole, half, quarter and eighth of an inch comes back as typed", () => {
    for (let v = 0.125; v <= 200; v += 0.125) { expect(cmTo(toCm(v, "in"), "in")).toBe(v); expect(sizeText([toCm(v, "in")], "in")).toBe(`${v} inch`); }
  });
  it("feet to two decimals come back as typed", () => {
    for (let i = 1; i <= 2000; i++) expect(cmTo(toCm(i / 100, "ft"), "ft")).toBe(i / 100);
  });
  it("shows a saved block in the unit picked", () => {
    const b = [116, 75, 50].map((x) => toCm(x, "in"));
    expect(sizeText(b, "in")).toBe("116 × 75 × 50 inch");
    expect(sizeText(b, "cm")).toBe("294.64 × 190.5 × 127 cm");
  });
});

describe("number boxes", () => {
  it("keep the number as typed, also half way through typing", () => {
    for (const v of ["", "5", "19.", "19.285", "0.05", ".5", "007"]) expect(numText(v)).toBe(v);
  });
  it("drop what is not part of a number", () => {
    expect(numText("1,250.50")).toBe("1250.50");
    expect(numText("50 inch")).toBe("50");
    expect(numText("1.2.3")).toBe("1.23");
    expect(numText("-50")).toBe("50");
    expect(numText("-50", true)).toBe("-50");
  });
  it("are never type=number again: browsers step those on scrolling", () => {
    const files = readdirSync("components/stone").filter((f) => f.endsWith(".tsx"));
    for (const f of files) expect(readFileSync(`components/stone/${f}`, "utf8"), f).not.toMatch(/<input[^>]*type="number"/);
  });
});
