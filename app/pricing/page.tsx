import type { Metadata } from "next";
import Link from "next/link";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { LangSwitch } from "@/components/stone/LangSwitch";
import Pricing from "@/components/Pricing";

export const metadata: Metadata = { title: "Pricing · Sankhya OS", description: "Sankhya OS pricing for marble and granite mines, processing units and depots. Tell us what you run and we will send a quote." };

export default function PricingPage() {
  return (
    <div className="site flex min-h-svh flex-col">
      <header className="mx-auto flex w-full max-w-7xl items-center gap-2 px-5 py-5 sm:gap-8 sm:px-8">
        <Logo />
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <LangSwitch /><ThemeToggle />
          <Link href="/contact" className="btn btn-quiet btn-sm max-sm:!px-2.5">Contact</Link>
          <Link href="/stone" className="btn btn-primary btn-sm max-sm:!px-2.5">Sign in</Link>
        </div>
      </header>
      {/* The pricing hero fills the first screen under the header; on a phone it simply stacks. */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 items-center px-5 pb-16 pt-6 sm:px-8 lg:pb-12 lg:pt-4">
        <Pricing title />
      </main>
    </div>
  );
}
