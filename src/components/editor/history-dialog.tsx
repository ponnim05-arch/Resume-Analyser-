"use client";

import { History, Loader2, RotateCcw } from "lucide-react";
import { useState } from "react";
import { ApiError, restoreVersion } from "@/lib/client/api";
import type { ResumeVersion } from "@/lib/schemas/api";
import { formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/misc";

/** Version history. The list is loaded when the user opens the dialog. */
export function HistoryDialog({
  projectId,
  open,
  versions,
  loading,
  error,
  onOpenChange,
  onRestored,
}: {
  projectId: string;
  open: boolean;
  versions: ResumeVersion[];
  loading: boolean;
  error: string | null;
  onOpenChange: (open: boolean) => void;
  onRestored: (version: ResumeVersion) => void;
}) {
  const [restoring, setRestoring] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const restore = async (versionId: string) => {
    setRestoring(versionId);
    setRestoreError(null);
    try {
      const result = await restoreVersion(projectId, versionId);
      onRestored(result.version);
      onOpenChange(false);
    } catch (caught) {
      setRestoreError(caught instanceof ApiError ? caught.message : "Could not restore that version.");
    } finally {
      setRestoring(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-4 w-4" aria-hidden="true" />
            Version history
          </DialogTitle>
          <DialogDescription>Restoring creates a new version from the selected one, so nothing is lost.</DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading versions…
          </div>
        ) : null}
        {error ? <Alert variant="danger">{error}</Alert> : null}
        {restoreError ? <Alert variant="danger">{restoreError}</Alert> : null}
        {!loading && versions.length === 0 ? <p className="text-sm text-slate-600">No versions yet.</p> : null}
        <ul className="max-h-96 space-y-2 overflow-y-auto">
          {versions.map((version) => (
            <li key={version.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900">
                  Version {version.versionNumber}
                  {version.label ? <span className="font-normal text-slate-600"> — {version.label}</span> : null}
                </p>
                <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                  {formatDateTime(version.createdAt)}
                  <Badge variant="outline">{version.createdBy === "ai" ? "AI accepted" : version.createdBy === "system" ? "Imported" : "You"}</Badge>
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => restore(version.id)} disabled={restoring !== null}>
                {restoring === version.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RotateCcw className="h-4 w-4" aria-hidden="true" />}
                Restore
              </Button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
