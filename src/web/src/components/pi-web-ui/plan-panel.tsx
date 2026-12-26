import { useEffect, useRef, useState } from "react";
import { MessageResponse } from "@/components/ai-elements/message";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { usePiWebUiStore } from "../../core/store";
import type { PlanTab } from "../../core/types";
import { AddToChatButton, type TranscriptQuote, TranscriptQuoteAction } from "./transcript-quote";

export default function PlanPanel({ tab, onQuote }: { tab: PlanTab; onQuote: (quote: TranscriptQuote) => void }) {
  const { plan } = tab;
  const ref = useRef<HTMLDivElement>(null);
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [copy, setCopy] = useState("Copy path");
  const [draft, setDraft] = useState<TranscriptQuote>();
  const connected = usePiWebUiStore((s) => s.connection === "connected");
  useEffect(() => {
    if (copy === "Copy path") return;
    const reset = window.setTimeout(() => setCopy("Copy path"), 1800);
    return () => window.clearTimeout(reset);
  }, [copy]);
  useEffect(() => {
    if (!connected) return;
    let ignore = false;
    const timer = window.setTimeout(
      () => {
        usePiWebUiStore
          .getState()
          .send("read_plan", { planId: plan.planId })
          .then((value) => {
            if (ignore) return;
            setMarkdown((value as { markdown: string | null }).markdown);
            setError("");
          })
          .catch((e) => {
            if (!ignore) setError(e.message);
          });
      },
      tab.revision ? 80 : 0,
    );
    return () => {
      ignore = true;
      window.clearTimeout(timer);
    };
  }, [connected, plan.planId, tab.revision]);
  return (
    <section aria-label="Plan brief" className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b px-4 py-2">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground" title={plan.path}>
          {plan.path.split(/[/\\]/).at(-1)}
        </span>
        <Button
          size="sm"
          variant="ghost"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(plan.path);
              setCopy("Copied");
            } catch {
              setCopy("Copy failed");
            }
          }}
        >
          {copy}
        </Button>
      </div>
      <div className="flex-1 overflow-auto px-5 py-6 text-sm leading-relaxed">
        {error ? (
          <p role="alert">{error}</p>
        ) : markdown ? (
          <div ref={ref} data-quote-source={`Plan: ${plan.title} (${plan.path})`}>
            <MessageResponse key={markdown} mode="static">
              {markdown}
            </MessageResponse>
          </div>
        ) : (
          <p role="status">Waiting for the brief…</p>
        )}
      </div>
      <TranscriptQuoteAction label="Comment" transcriptRef={ref} disabled={!!draft} onQuote={setDraft} />
      {draft && (
        <form
          className="space-y-3 border-t p-4"
          onSubmit={(e) => {
            e.preventDefault();
            onQuote({ ...draft, comment: draft.comment?.trim() ?? "" });
            setDraft(undefined);
          }}
        >
          <blockquote className="max-h-24 overflow-auto border-l-2 pl-3 text-sm text-muted-foreground">
            {draft.text}
          </blockquote>
          <Textarea
            aria-label="Plan comment"
            placeholder="Suggest a change…"
            value={draft.comment ?? ""}
            onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div className="flex items-center justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(undefined)}>
              Cancel
            </Button>
            <AddToChatButton />
          </div>
        </form>
      )}
    </section>
  );
}
