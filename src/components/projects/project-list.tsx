"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Copy, FileText, FolderOpen, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ApiError, deleteProject, duplicateProject, listProjects, updateProject } from "@/lib/client/api";
import type { ProjectSummary } from "@/lib/schemas/api";
import { formatRelativeTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, Input } from "@/components/ui/input";
import { Alert, EmptyState } from "@/components/ui/misc";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { scoreColor } from "@/components/analysis/labels";

const STATUS_BADGE: Record<ProjectSummary["status"], { label: string; variant: "secondary" | "success" | "outline" }> = {
  draft: { label: "Draft", variant: "secondary" },
  analyzed: { label: "Analyzed", variant: "success" },
  archived: { label: "Archived", variant: "outline" },
};

export function ProjectList({ initialProjects }: { initialProjects: ProjectSummary[] }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["projects"], queryFn: listProjects, initialData: { projects: initialProjects } });
  const projects = useMemo(() => data?.projects ?? [], [data]);
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [renaming, setRenaming] = useState<ProjectSummary | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["projects"] });
  const mutation = useMutation({
    mutationFn: async (action: { type: "rename"; id: string; name: string } | { type: "archive"; id: string; archived: boolean } | { type: "duplicate"; id: string } | { type: "delete"; id: string }) => {
      if (action.type === "rename") return updateProject(action.id, { name: action.name });
      if (action.type === "archive") return updateProject(action.id, { archived: action.archived });
      if (action.type === "duplicate") return duplicateProject(action.id);
      return deleteProject(action.id);
    },
    onSuccess: invalidate,
    onError: (caught) => setError(caught instanceof ApiError ? caught.message : "The action failed. Please try again."),
  });

  const visible = useMemo(() => projects.filter((project) => (tab === "archived" ? project.archivedAt !== null : project.archivedAt === null)), [projects, tab]);
  const archivedCount = projects.filter((project) => project.archivedAt !== null).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onValueChange={(value) => setTab(value as "active" | "archived")}>
          <TabsList>
            <TabsTrigger value="active">Active ({projects.length - archivedCount})</TabsTrigger>
            <TabsTrigger value="archived">Archived ({archivedCount})</TabsTrigger>
          </TabsList>
        </Tabs>
        <Button asChild>
          <Link href="/projects/new">
            <Plus className="h-4 w-4" aria-hidden="true" />
            New analysis
          </Link>
        </Button>
      </div>

      {error ? <Alert variant="danger">{error}</Alert> : null}

      {visible.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-10 w-10" aria-hidden="true" />}
          title={tab === "active" ? "No projects yet" : "No archived projects"}
          description={
            tab === "active"
              ? "Create a project for each role you are targeting. Upload one base resume and keep job-specific versions side by side."
              : "Archived projects are hidden from the active list. Restore one to keep working on it."
          }
          action={
            tab === "active" ? (
              <Button asChild>
                <Link href="/projects/new">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create your first analysis
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((project) => {
            const status = STATUS_BADGE[project.status];
            return (
              <li key={project.id}>
                <Card className="h-full transition-shadow hover:shadow-md">
                  <CardContent className="flex h-full flex-col gap-3 p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link href={`/projects/${project.id}`} className="block truncate text-base font-semibold text-slate-900 hover:text-indigo-600">
                          {project.name}
                        </Link>
                        <p className="mt-0.5 truncate text-sm text-slate-600">
                          {[project.targetJobTitle, project.companyName].filter(Boolean).join(" · ") || "No target role set"}
                        </p>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for ${project.name}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => router.push(`/projects/${project.id}`)}>
                            <FolderOpen className="h-4 w-4" /> Open results
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => {
                              setRenaming(project);
                              setRenameValue(project.name);
                            }}
                          >
                            <Pencil className="h-4 w-4" /> Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => mutation.mutate({ type: "duplicate", id: project.id })}>
                            <Copy className="h-4 w-4" /> Duplicate
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => mutation.mutate({ type: "archive", id: project.id, archived: project.archivedAt === null })}>
                            {project.archivedAt === null ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}
                            {project.archivedAt === null ? "Archive" : "Restore"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-rose-600" onSelect={() => setDeleting(project)}>
                            <Trash2 className="h-4 w-4" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge variant={status.variant}>{status.label}</Badge>
                      {project.latestScore !== null ? (
                        <span className={`text-sm font-semibold tabular-nums ${scoreColor(project.latestScore)}`}>Score {project.latestScore}</span>
                      ) : (
                        <span className="text-sm text-slate-500">Not analyzed</span>
                      )}
                    </div>

                    <p className="mt-auto text-xs text-slate-500">
                      Updated {formatRelativeTime(project.updatedAt)} · {project.analysisCount} {project.analysisCount === 1 ? "analysis" : "analyses"}
                    </p>

                    <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                      <Button size="sm" variant="outline" asChild>
                        <Link href={`/projects/${project.id}`}>Results</Link>
                      </Button>
                      <Button size="sm" variant="outline" asChild>
                        <Link href={`/projects/${project.id}/editor`}>Edit</Link>
                      </Button>
                      <Button size="sm" variant="ghost" asChild>
                        <Link href={`/projects/${project.id}/export`}>Export</Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={renaming !== null} onOpenChange={(open) => !open && setRenaming(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
            <DialogDescription>Choose a name that describes the role you are targeting.</DialogDescription>
          </DialogHeader>
          <Field label="Project name" htmlFor="rename">
            <Input id="rename" value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={120} autoFocus />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenaming(null)}>
              Cancel
            </Button>
            <Button
              disabled={renameValue.trim().length === 0 || mutation.isPending}
              onClick={async () => {
                if (!renaming) return;
                await mutation.mutateAsync({ type: "rename", id: renaming.id, name: renameValue.trim() }).catch(() => undefined);
                setRenaming(null);
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the uploaded resume, every version, all analyses and exports for this project. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleting) return;
                await mutation.mutateAsync({ type: "delete", id: deleting.id }).catch(() => undefined);
                setDeleting(null);
              }}
            >
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
