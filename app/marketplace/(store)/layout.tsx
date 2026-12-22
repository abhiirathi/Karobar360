import { SavedProvider } from "@/components/market/saved";

/** A company's own site: its name on top, only its stock in it. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <SavedProvider>{children}</SavedProvider>;
}
