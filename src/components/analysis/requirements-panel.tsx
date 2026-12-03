"use client";

import { useMemo, useState } from "react";
import type { RequirementMatch } from "@/lib/schemas/analysis";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RequirementRow, UnclearNotice } from "./panels";

type Filter = "all" | "matched" | "partial" | "missing" | "unclear";

export function RequirementsPanel({ matches }: { matches: RequirementMatch[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const counts = useMemo(
    () => ({
      all: matches.length,
      matched: matches.filter((match) => match.status === "matched").length,
      partial: matches.filter((match) => match.status === "partial").length,
      missing: matches.filter((match) => match.status === "missing").length,
      unclear: matches.filter((match) => match.status === "unclear").length,
    }),
    [matches],
  );
  const visible = filter === "all" ? matches : matches.filter((match) => match.status === filter);
  return (
    <div className="space-y-4">
      <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)}>
        <TabsList>
          <TabsTrigger value="all">All ({counts.all})</TabsTrigger>
          <TabsTrigger value="matched">Matched ({counts.matched})</TabsTrigger>
          <TabsTrigger value="partial">Partial ({counts.partial})</TabsTrigger>
          <TabsTrigger value="missing">Not shown ({counts.missing})</TabsTrigger>
          <TabsTrigger value="unclear">Unclear ({counts.unclear})</TabsTrigger>
        </TabsList>
      </Tabs>
      <UnclearNotice count={counts.unclear} />
      {visible.length === 0 ? (
        <p className="text-sm text-slate-600">No requirements in this view.</p>
      ) : (
        <ul className="space-y-3">
          {visible.map((match) => (
            <RequirementRow key={match.requirementId} match={match} />
          ))}
        </ul>
      )}
    </div>
  );
}
