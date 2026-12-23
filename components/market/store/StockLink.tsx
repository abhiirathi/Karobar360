"use client";
import Link from "next/link";
import { useWhere } from "../where";
import { EMPTY, toQuery, type Filters } from "@/lib/market/filters";

export const PICK = "mk-pick";
/** Opens the company's stock with a filter on. On the first page of its site the list changes in place and scrolls into view. */
export default function StockLink({ f, children, className, onGo, ...rest }: { f: Partial<Filters>; children: React.ReactNode; className?: string; onGo?: () => void } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const base = useWhere().home || "/", q = toQuery({ ...EMPTY, ...f });
  return (
    <Link href={`${base}${q ? `?${q}` : ""}#stock`} className={className} {...rest} onClick={(e) => {
      onGo?.();
      if (window.location.pathname !== base || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      window.dispatchEvent(new CustomEvent(PICK, { detail: f }));
      document.getElementById("stock")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }}>{children}</Link>
  );
}
