import Link from "next/link";
import Image from "next/image";

/** SankhyaOS, on its marketplace. */
export default function Brand() {
  return (
    <Link href="/marketplace" aria-label="SankhyaOS Marketplace home" className="focusable inline-flex items-center gap-2.5 rounded-md">
      <Image src="/brand/sankhyaos-mark.png" alt="" width={341} height={271} priority className="h-8 w-auto" aria-hidden />
      <span className="leading-none"><span className="block text-[1.12rem] font-semibold tracking-tight">SankhyaOS</span><span className="mt-1 block text-[0.8rem] text-accent">Marketplace</span></span>
    </Link>
  );
}
