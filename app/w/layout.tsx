import type { Metadata } from "next";

export const metadata: Metadata = { title: "Dashboards · SankhyaOS", robots: { index: false } };

export default function WorkspacesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
