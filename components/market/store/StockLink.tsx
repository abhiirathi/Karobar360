"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { EMPTY, toQuery, type Filters } from "@/lib/market/filters";

export const PICK = "mk-pick";
/** Opens the company's stock with a filter on. On the company's own page the list changes in place and scrolls into view. */
export default function StockLink({ slug, f, children, className, onGo, ...rest }: { slug: string; f: Partial<Filters>; children: React.ReactNode; className?: string; onGo?: () => void } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const path = usePathname(), here = path === `/marketplace/${slug}`, q = toQuery({ ...EMPTY, ...f });
  return (
    <Link href={`/marketplace/${slug}${q ? `?${q}` : ""}#stock`} className={className} {...rest} onClick={(e) => {
      onGo?.();
      if (!here || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      window.dispatchEvent(new CustomEvent(PICK, { detail: f }));
      document.getElementById("stock")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }}>{children}</Link>
  );
}
