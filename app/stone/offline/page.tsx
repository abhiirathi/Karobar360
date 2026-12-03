import type { Metadata } from "next";
import StoneApp from "@/components/stone/StoneApp";

export const metadata: Metadata = {
  title: "Sankhya OS · pen drive edition",
  description: "Sankhya OS for natural stone businesses, with the data kept on your own pen drive.",
  robots: { index: false },
};

// The pen drive edition: no sign-in, data in this browser profile (on the drive, in the desktop shell),
// licence by trial or activation code for this drive.
export default function Page() {
  return <StoneApp mode="offline" />;
}
