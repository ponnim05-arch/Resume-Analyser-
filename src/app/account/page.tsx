import { AccountClient } from "@/components/auth/account-client";
import { AppHeader, SiteFooter } from "@/components/layout/app-header";
import { requireUserPage } from "@/lib/server/auth/page";

export const dynamic = "force-dynamic";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUserPage("/account");
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <h1 className="mb-6 text-2xl font-bold text-slate-900">Account settings</h1>
        <AccountClient user={user} />
      </main>
      <SiteFooter />
    </div>
  );
}
