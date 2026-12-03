"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, runAnalysis } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";

export function RerunButton({ projectId, label = "Re-run analysis" }: { projectId: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await runAnalysis(projectId);
      setMessage(result.cached ? "Nothing changed since the last analysis, so the existing result is shown." : "Analysis updated.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "The analysis failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button variant="outline" onClick={run} disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
        {busy ? "Analyzing…" : label}
      </Button>
      {error ? <Alert variant="danger">{error}</Alert> : null}
      {message ? <p className="text-xs text-slate-500">{message}</p> : null}
    </div>
  );
}
