import type { Metadata } from "next";
import StoneApp from "@/components/stone/StoneApp";

export const metadata: Metadata = {
  title: "Natural stones · Sankhya OS",
  description: "Mines, manufacturing unit, depot and imports for natural stone businesses.",
};

export default function Page() {
  return <StoneApp mode="cloud" />;
}
