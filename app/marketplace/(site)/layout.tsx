import Rail from "@/components/market/Rail";
import { SavedProvider } from "@/components/market/saved";
import { currentUser } from "@/lib/server/auth";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await currentUser();
  return (
    <SavedProvider>
      <div className="lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-accent-ink">Skip to the stones</a>
        <Rail company={!!u} />
        <div className="min-w-0 pb-24 lg:pb-0">
          <main id="main" className="min-h-[80vh]">{children}</main>
          <footer className="mk-wrap pb-10 pt-20 text-[0.86rem] text-ink-3"><p className="max-w-[90ch] border-t border-surface-3 pt-6">SankhyaOS passes your enquiry to the supplier and takes no part in the sale. Stock and prices can change before you book, so confirm size, shade and price first. Room views and stones marked as drawings were made for this site.</p></footer>
        </div>
      </div>
    </SavedProvider>
  );
}
