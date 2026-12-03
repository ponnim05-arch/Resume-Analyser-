import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getOptionalUser } from "@/lib/server/auth/guards";
import { AuthForm, AuthShell } from "@/components/auth/auth-form";

export const dynamic = "force-dynamic";

export const metadata = { title: "Create account" };

export default async function RegisterPage() {
  if (await getOptionalUser()) redirect("/dashboard");
  return (
    <AuthShell
      title="Create your account"
      description="Your resumes are private to your account and can be deleted at any time."
      footer={
        <>
          Already have an account?{" "}
          <a href="/login" className="font-medium text-indigo-600 hover:underline">
            Sign in
          </a>
        </>
      }
    >
      <Suspense fallback={<div className="h-72 animate-pulse rounded-lg bg-slate-100" />}>
        <AuthForm mode="register" />
      </Suspense>
    </AuthShell>
  );
}
