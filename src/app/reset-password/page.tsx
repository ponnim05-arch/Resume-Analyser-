import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-form";
import { ResetPasswordForm } from "@/components/auth/password-forms";

export const dynamic = "force-dynamic";

export const metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Choose a new password" description="Reset links can be used once and expire after one hour.">
      <Suspense fallback={<div className="h-48 animate-pulse rounded-lg bg-slate-100" />}>
        <ResetPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
