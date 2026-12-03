import type { MatchStatus, MatchType } from "@/lib/schemas/analysis";
import type { BadgeProps } from "@/components/ui/badge";

export const STATUS_BADGE: Record<MatchStatus, { label: string; variant: BadgeProps["variant"] }> = {
  matched: { label: "Matched", variant: "success" },
  partial: { label: "Partially matched", variant: "warning" },
  missing: { label: "Not shown in resume", variant: "danger" },
  unclear: { label: "Unclear — not scored", variant: "secondary" },
};

export const MATCH_TYPE_LABEL: Record<MatchType, string> = {
  exact: "Exact term in resume",
  alias: "Alias or abbreviation",
  related: "Related term (inferred)",
  contextual: "Wording overlap",
  title: "Role or title alignment",
  none: "No supporting evidence found",
};

export const PRIORITY_BADGE = {
  high: { label: "High priority", variant: "danger" as const },
  medium: { label: "Medium priority", variant: "warning" as const },
  low: { label: "Low priority", variant: "secondary" as const },
};

export function scoreColor(score: number | null): string {
  if (score === null) return "text-slate-500";
  if (score >= 80) return "text-emerald-600";
  if (score >= 65) return "text-indigo-600";
  if (score >= 45) return "text-amber-600";
  return "text-rose-600";
}

export function scoreStroke(score: number): string {
  if (score >= 80) return "#059669";
  if (score >= 65) return "#4f46e5";
  if (score >= 45) return "#d97706";
  return "#e11d48";
}

export function scoreBarColor(score: number | null): string {
  if (score === null) return "bg-slate-300";
  if (score >= 80) return "bg-emerald-600";
  if (score >= 65) return "bg-indigo-600";
  if (score >= 45) return "bg-amber-500";
  return "bg-rose-600";
}

export function deltaLabel(delta: number | null): string {
  if (delta === null) return "—";
  if (delta === 0) return "0";
  return delta > 0 ? `+${delta}` : `${delta}`;
}
