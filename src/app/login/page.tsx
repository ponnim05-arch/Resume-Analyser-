import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getOptionalUser } from "@/lib/server/auth/guards";
import { AuthForm, AuthShell } from "@/components/auth/auth-form";

export const dynamic = "force-dynamic";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getOptionalUser()) redirect("/dashboard");
  return (
    <AuthShell
      title="Sign in"
      description="Continue to your resume projects."
      footer={
        <>
          New here?{" "}
          <a href="/register" className="font-medium text-indigo-600 hover:underline">
            Create an account
          </a>
        </>
      }
    >
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-100" />}>
        <AuthForm mode="login" />
      </Suspense>
    </AuthShell>
  );
}
