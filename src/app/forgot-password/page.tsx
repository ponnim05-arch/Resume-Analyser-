import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-form";
import { ForgotPasswordForm } from "@/components/auth/password-forms";

export const dynamic = "force-dynamic";

export const metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Reset your password" description="Enter your email and we will send a one-hour reset link.">
      <Suspense fallback={<div className="h-48 animate-pulse rounded-lg bg-slate-100" />}>
        <ForgotPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
