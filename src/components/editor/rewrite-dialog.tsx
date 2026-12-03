"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { ApiError, rewrite } from "@/lib/client/api";
import type { RewriteRequest, RewriteResponse } from "@/lib/schemas/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";

export interface RewriteTarget {
  kind: RewriteRequest["kind"];
  original: string;
  context?: RewriteRequest["context"];
  apply: (text: string) => void;
}

interface RewriteState {
  target: RewriteTarget | null;
  loading: boolean;
  result: RewriteResponse | null;
  selected: number;
  draft: string;
  error: string | null;
}

const INITIAL: RewriteState = { target: null, loading: false, result: null, selected: 0, draft: "", error: null };

/**
 * Request state for the AI writing assistant. Requests are started from user
 * actions, never from effects, and stale responses are discarded.
 */
export function useRewrite() {
  const [state, setState] = useState<RewriteState>(INITIAL);
  const requestId = useRef(0);

  const start = useCallback((target: RewriteTarget) => {
    const id = ++requestId.current;
    setState({ target, loading: true, result: null, selected: 0, draft: "", error: null });
    rewrite({ text: target.original, kind: target.kind, context: target.context, useAi: true })
      .then((response) => {
        if (requestId.current !== id) return;
        setState((current) => ({
          ...current,
          loading: false,
          result: response,
          selected: 0,
          draft: response.alternatives[0]?.text ?? target.original,
        }));
      })
      .catch((caught: unknown) => {
        if (requestId.current !== id) return;
        setState((current) => ({ ...current, loading: false, error: caught instanceof ApiError ? caught.message : "The rewrite request failed." }));
      });
  }, []);

  const close = useCallback(() => {
    requestId.current += 1;
    setState(INITIAL);
  }, []);

  const select = useCallback((index: number) => {
    setState((current) => ({ ...current, selected: index, draft: current.result?.alternatives[index]?.text ?? current.draft }));
  }, []);

  const setDraft = useCallback((draft: string) => setState((current) => ({ ...current, draft })), []);

  return { state, start, close, select, setDraft };
}

/**
 * AI writing assistant. Shows the original next to the proposed wording,
 * labels it as AI-generated, and only changes the resume when the user accepts.
 */
export function RewriteDialog({
  state,
  onClose,
  onSelect,
  onDraftChange,
}: {
  state: RewriteState;
  onClose: () => void;
  onSelect: (index: number) => void;
  onDraftChange: (draft: string) => void;
}) {
  const { target, loading, result, selected, draft, error } = state;
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Rewrite with AI
            <Badge variant="info">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              AI-generated — review before accepting
            </Badge>
          </DialogTitle>
          <DialogDescription>
            Nothing changes until you accept. You can edit the proposed wording first. We never add skills, employers or numbers that are not in your original text.
          </DialogDescription>
        </DialogHeader>

        {target ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Original</p>
              <p className="mt-1 text-sm text-slate-800">{target.original || "(empty)"}</p>
            </div>

            {loading ? (
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Generating alternatives…
              </div>
            ) : null}
            {error ? <Alert variant="danger">{error}</Alert> : null}

            {result ? (
              <>
                {!result.aiUsed ? (
                  <Alert variant="info">
                    No language model is configured for this deployment, so these are rule-based wording improvements rather than AI output.
                  </Alert>
                ) : null}
                <fieldset className="space-y-2">
                  <legend className="text-sm font-semibold text-slate-800">Choose a starting point</legend>
                  {result.alternatives.map((alternative, index) => (
                    <label
                      key={`${alternative.label}-${index}`}
                      className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${selected === index ? "border-indigo-500 bg-indigo-50/50" : "border-slate-200"}`}
                    >
                      <input type="radio" name="alternative" className="mt-1 h-4 w-4" checked={selected === index} onChange={() => onSelect(index)} />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">{alternative.label}</span>
                        <span className="mt-0.5 block text-sm text-slate-800">{alternative.text}</span>
                        <span className="mt-1 block text-xs text-slate-600">{alternative.rationale}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>

                <div>
                  <label htmlFor="rewrite-draft" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Your version (editable)
                  </label>
                  <Textarea id="rewrite-draft" value={draft} onChange={(event) => onDraftChange(event.target.value)} className="min-h-28" />
                </div>

                {result.questions.length > 0 ? (
                  <Alert variant="warning" title="To make this stronger, answer these">
                    <ul className="list-disc space-y-1 pl-5">
                      {result.questions.map((question) => (
                        <li key={question}>{question}</li>
                      ))}
                    </ul>
                  </Alert>
                ) : null}
                {result.warnings.length > 0 ? (
                  <Alert variant="warning" title="Check before accepting">
                    <ul className="list-disc space-y-1 pl-5">
                      {result.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </Alert>
                ) : null}
                <p className="text-xs text-slate-500">
                  {result.aiUsed ? `Generated by ${result.provider} · ${result.model}` : "Rule-based"} · prompt version {result.promptVersion}
                </p>
              </>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Reject
          </Button>
          <Button
            disabled={!result || loading || draft.trim().length === 0}
            onClick={() => {
              if (!target) return;
              target.apply(draft.trim());
              onClose();
            }}
          >
            Accept and replace
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
