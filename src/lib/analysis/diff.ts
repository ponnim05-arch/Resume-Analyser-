import type { Analysis, CategoryKey, MatchStatus } from "../schemas/analysis";

/** Comparison between two analysis snapshots (FR-10, Step 7). */

export interface CategoryDelta {
  key: CategoryKey;
  label: string;
  previous: number | null;
  current: number | null;
  delta: number | null;
}

export interface RequirementChange {
  requirementId: string;
  requirementText: string;
  from: MatchStatus | "new";
  to: MatchStatus | "removed";
}

export interface AnalysisDiff {
  previousScore: number | null;
  currentScore: number;
  totalDelta: number | null;
  categoryDeltas: CategoryDelta[];
  changedCategories: CategoryDelta[];
  requirementChanges: RequirementChange[];
  newlyMatched: RequirementChange[];
  remainingGaps: { requirementText: string; status: MatchStatus }[];
  summary: string;
}

export function compareAnalyses(previous: Analysis | null, current: Analysis): AnalysisDiff {
  const categoryDeltas: CategoryDelta[] = current.categories.map((category) => {
    const before = previous?.categories.find((item) => item.key === category.key);
    const previousScore = before ? before.score : null;
    const currentScore = category.score;
    return {
      key: category.key,
      label: category.label,
      previous: previousScore,
      current: currentScore,
      delta: previousScore !== null && currentScore !== null ? currentScore - previousScore : null,
    };
  });

  const requirementChanges: RequirementChange[] = [];
  if (previous) {
    const beforeById = new Map(previous.requirementMatches.map((match) => [match.requirementId, match]));
    const afterById = new Map(current.requirementMatches.map((match) => [match.requirementId, match]));
    for (const match of current.requirementMatches) {
      const before = beforeById.get(match.requirementId);
      const from = before ? before.status : "new";
      if (from !== match.status) {
        requirementChanges.push({
          requirementId: match.requirementId,
          requirementText: match.requirementText,
          from,
          to: match.status,
        });
      }
    }
    for (const match of previous.requirementMatches) {
      if (!afterById.has(match.requirementId)) {
        requirementChanges.push({
          requirementId: match.requirementId,
          requirementText: match.requirementText,
          from: match.status,
          to: "removed",
        });
      }
    }
  }

  const newlyMatched = requirementChanges.filter((change) => change.to === "matched" && change.from !== "matched");
  const remainingGaps = current.requirementMatches
    .filter((match) => match.status === "missing" || match.status === "partial")
    .map((match) => ({ requirementText: match.requirementText, status: match.status }));
  const changedCategories = categoryDeltas.filter((delta) => delta.delta !== null && delta.delta !== 0);
  const totalDelta = previous ? current.totalScore - previous.totalScore : null;

  let summary: string;
  if (!previous) {
    summary = "This is the first analysis for this project.";
  } else if (totalDelta === 0) {
    summary = "The score is unchanged. No requirement changed status.";
  } else {
    const direction = (totalDelta ?? 0) > 0 ? "increased" : "decreased";
    const parts: string[] = [];
    if (changedCategories.length) {
      parts.push(
        changedCategories
          .slice(0, 3)
          .map((delta) => `${delta.label} ${delta.delta && delta.delta > 0 ? "+" : ""}${delta.delta}`)
          .join(", "),
      );
    }
    if (newlyMatched.length) parts.push(`${newlyMatched.length} requirement${newlyMatched.length === 1 ? "" : "s"} newly matched`);
    summary = `Score ${direction} by ${Math.abs(totalDelta ?? 0)} point${Math.abs(totalDelta ?? 0) === 1 ? "" : "s"}.${parts.length ? ` ${parts.join("; ")}.` : ""}`;
  }

  return {
    previousScore: previous?.totalScore ?? null,
    currentScore: current.totalScore,
    totalDelta,
    categoryDeltas,
    changedCategories,
    requirementChanges,
    newlyMatched,
    remainingGaps,
    summary,
  };
}
