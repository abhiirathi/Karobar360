import type { Metadata } from "next";
import Link from "next/link";
import Logo from "@/components/Logo";
import Admin from "@/components/admin/Admin";
import { currentUser } from "@/lib/server/auth";
import { isAdmin } from "@/lib/server/license";

export const metadata: Metadata = { title: "Admin · Karobar360", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Karobar360's own admin: every install (web, app, pen drive), activation codes and referrals. */
export default async function Page() {
  const u = await currentUser();
  const ok = u ? await isAdmin(u.me.login) : false;
  if (!ok) {
    return (
      <main className="grid min-h-screen place-items-center px-6">
        <div className="max-w-sm text-center">
          <div className="flex justify-center"><Logo /></div>
          <h1 className="mt-6 text-xl font-semibold">{u ? "This page is for the Karobar360 team" : "Sign in to open the admin"}</h1>
          <p className="mt-2 text-ink-2">{u ? `${u.me.login} is not on the admin list.` : "Use the email that is on the admin list."}</p>
          {!u && <Link href="/stone" className="btn btn-primary mt-6">Sign in</Link>}
        </div>
      </main>
    );
  }
  return <Admin me={u!.me.login} />;
}
