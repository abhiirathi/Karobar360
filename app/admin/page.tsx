import type { Metadata } from "next";
import Admin from "@/components/admin/Admin";
import AdminLogin from "@/components/admin/AdminLogin";
import { adminUser } from "@/lib/server/adminAuth";

export const metadata: Metadata = { title: "Admin · Sankhya OS", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Sankhya OS's own admin: every install (web, app, pen drive), activation codes and referrals. Password protected. */
export default async function Page() {
  const login = await adminUser();
  return login ? <Admin me={login} /> : <AdminLogin />;
}
