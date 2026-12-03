"use client";

import { Loader2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, deleteAccount } from "@/lib/client/api";
import type { User } from "@/lib/schemas/api";
import { formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm";
import { Field, Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";

export function AccountClient({ user }: { user: User }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password);
      router.replace("/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not delete the account.");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>You are signed in as {user.email}.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-slate-600">
          <p>Member since {formatDate(user.createdAt)}.</p>
          <p>
            Read how your data is stored and used on the{" "}
            <Link href="/privacy" className="text-indigo-600 underline">
              privacy &amp; data use
            </Link>{" "}
            page.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-rose-700">Delete account</CardTitle>
          <CardDescription>
            This permanently deletes your account and every project, resume file, version, analysis and export. It cannot be undone.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? <Alert variant="danger">{error}</Alert> : null}
          <Field label="Confirm your password" htmlFor="delete-password">
            <Input id="delete-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </Field>
          <ConfirmButton
            title="Delete your account?"
            description="Every project, uploaded resume, version, analysis and export will be permanently removed."
            confirmLabel={busy ? "Deleting…" : "Delete my account"}
            onConfirm={() => {
              if (password.length > 0) void remove();
              else setError("Enter your password to confirm.");
            }}
          >
            <Button variant="destructive" disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
              Delete account
            </Button>
          </ConfirmButton>
        </CardContent>
      </Card>
    </div>
  );
}
