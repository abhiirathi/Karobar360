import Link from "next/link";
import Image from "next/image";

// The SankhyaOS logo: the green marble cube breaking into data, with the wordmark beside it.
export default function Logo({ href = "/", light = false }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className="focusable inline-flex items-center gap-2 rounded-md" aria-label="SankhyaOS home">
      <Image src="/brand/sankhyaos-mark.png" alt="" width={341} height={271} priority className="h-[26px] w-auto" aria-hidden="true" />
      <span className={`text-[1.05rem] font-semibold tracking-tight ${light ? "text-night-ink" : "text-ink"}`}>SankhyaOS</span>
    </Link>
  );
}
