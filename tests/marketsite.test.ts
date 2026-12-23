import { describe, expect, it } from "vitest";
import { cleanPath, companyOfHost, companyUrl, mainOrigin, publicUrl } from "@/lib/market/site";
import { slugProblem, stonePath, idOfPath, validSlug } from "@/lib/market/project";

describe("company sites", () => {
  it("reads the company from the host", () => {
    expect(companyOfHost("shyamstones.sankhyaos.co.in")).toBe("shyamstones");
    expect(companyOfHost("ShyamStones.sankhyaos.co.in:443")).toBe("shyamstones");
    expect(companyOfHost("shyamstones.localhost:3000")).toBe("shyamstones");
    for (const h of ["www.sankhyaos.co.in", "sankhyaos.co.in", "api.sankhyaos.co.in", "localhost:3000", "karobar360-ecru.vercel.app", "a.b.sankhyaos.co.in", "shyamstones.sankhyaos.co.in.evil.com", "evilsankhyaos.co.in", ""]) expect(companyOfHost(h)).toBe("");
  });
  it("builds links for the host in use", () => {
    expect(companyUrl("www.sankhyaos.co.in", "shyamstones")).toBe("https://shyamstones.sankhyaos.co.in/");
    expect(companyUrl("localhost:3111", "shyamstones", "/board")).toBe("http://shyamstones.localhost:3111/board");
    expect(companyUrl("karobar360-ecru.vercel.app", "shyamstones", "/a--1")).toBe("/store/shyamstones/a--1");
    expect(mainOrigin("shyamstones.sankhyaos.co.in")).toBe("https://www.sankhyaos.co.in");
    expect(mainOrigin("www.sankhyaos.co.in")).toBe("");
    expect(publicUrl("shyamstones", `/${stonePath({ id: "l2", name: "Udaipur Green" })}`)).toBe("https://shyamstones.sankhyaos.co.in/udaipur-green--l2");
    expect(idOfPath("udaipur-green--l2")).toBe("l2");
  });
  it("never sends anyone to another site", () => {
    for (const p of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "/a\r\nSet-Cookie:x", "", null]) expect(cleanPath(p)).toBe("/");
    expect(cleanPath("/udaipur-green--l2?kind=slab")).toBe("/udaipur-green--l2?kind=slab");
  });
  it("keeps our own names out of reach", () => {
    for (const s of ["www", "api", "mail", "app", "staging", "admin", "stone", "pass", "store"]) { expect(validSlug(s)).toBe(false); expect(slugProblem(s)).not.toBe(""); }
  });
});
