"use client";
import { createContext, useContext } from "react";
import { stonePath } from "@/lib/market/project";
import type { Listing } from "@/lib/market/types";

/** Whose site this is. On a company's own site `slug` is its address, `home` the start of its links and `main` the marketplace's address. */
type Where = { slug: string; home: string; main: string };
const Ctx = createContext<Where>({ slug: "", home: "", main: "" });
export const useWhere = () => useContext(Ctx);
export const WhereProvider = ({ value, children }: { value: Where; children: React.ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
/** A stone's page: inside the company's own site while the visitor is there, else on the marketplace. */
export function useStoneHref() {
  const w = useWhere();
  return (x: Pick<Listing, "yard" | "id" | "name">) => (w.slug && x.yard === w.slug ? `${w.home}/${stonePath(x)}` : `${w.main}/marketplace/${x.yard}/${stonePath(x)}`);
}
