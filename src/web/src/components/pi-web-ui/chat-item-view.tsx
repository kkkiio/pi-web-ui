import type { DilViewState } from "@kkkiio/dil-core";
import { DilHostContext, DilRenderer } from "@kkkiio/dil-react";
import type { DilHost } from "@kkkiio/dil-runtime";
import { BellIcon, ChevronRightIcon, CopyIcon, EllipsisIcon, MessageSquarePlusIcon } from "lucide-react";
import { nanoid } from "nanoid";
import { useEffect, useMemo, useRef } from "react";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@/components/ai-elements/reasoning";
import { Tool, ToolContent, ToolHeader } from "@/components/ai-elements/tool";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { isQuestionTool, readQuestions } from "../../../../../extensions/question-protocol.ts";
import { usePiWebUiStore } from "../../core/store";
import { formatToolSummary, isToolExpandable } from "../../core/tool-summary";
import type { ChatItem } from "../../core/types";
import { lensComponents, piComponents } from "./dil-components";
import { QuestionCards } from "./question-cards";
import { ToolCallDetails } from "./tool-call-details";
import type { TranscriptQuote } from "./transcript-quote";

export function ChatItemView({
  item: transcriptItem,
  onCopy,
  onQuote,
  onToggleTool,
  reasoningRow = false,
  theme,
}: {
  item: ChatItem;
  onCopy: (text: string) => Promise<void> | void;
  onQuote: (quote: TranscriptQuote) => void;
  onToggleTool: (id: string, open: boolean) => void;
  reasoningRow?: boolean;
  theme: "light" | "dark";
}) {
  const item = usePiWebUiStore((state) =>
    transcriptItem.kind === "message" && transcriptItem.streaming && state.streamingMessage?.id === transcriptItem.id
      ? state.streamingMessage
      : transcriptItem,
  );

  // The browser half of DIL's `GenUI` (`#48`): a card's button sends a turn directly. The
  // composer is not involved — no draft, no prefill — and `busy` disables every card
  // action while Pi is working.
  const chatStatus = usePiWebUiStore((state) => state.chatStatus);
  const connection = usePiWebUiStore((state) => state.connection);
  const loadingTreeEntryId = usePiWebUiStore((state) => state.loadingTreeEntryId);
  const sendPrompt = usePiWebUiStore((state) => state.sendPrompt);
  const dilHost = useMemo<DilHost>(
    () => ({
      issueNewTurn: async (prompt) => {
        await sendPrompt({ message: prompt });
      },
      // `error` is not busy: a rejection leaves `chatStatus` there, and `sendPrompt` allows a
      // retry from it — so a failed card submission must stay clickable. Only the two
      // in-flight states block, plus a Save & Send rewind (`loadingTreeEntryId`, the same
      // condition that blocks the composer while the session tree moves).
      busy:
        chatStatus === "submitted" ||
        chatStatus === "streaming" ||
        connection !== "connected" ||
        loadingTreeEntryId !== null,
    }),
    [sendPrompt, chatStatus, connection, loadingTreeEntryId],
  );
  const viewStateScope = usePiWebUiStore((state) => state.viewStateScope);
  const lensEnabled = usePiWebUiStore((state) => state.gitStatus?.isRepo === true);
  const entryId = item.kind === "message" && item.role === "assistant" && !item.streaming ? item.entryId : undefined;
  const pendingViewState = useRef<{ scope: string; state: DilViewState } | null>(null);
  useEffect(() => {
    const pending = pendingViewState.current;
    if (!pending) return;
    if (pending.scope !== viewStateScope) {
      pendingViewState.current = null;
    } else if (entryId && connection === "connected" && loadingTreeEntryId === null) {
      pendingViewState.current = null;
      void usePiWebUiStore
        .getState()
        .send("save_dil_view_state", {
          scope: pending.scope,
          entryId,
          viewState: pending.state,
        })
        .catch(() => {});
    }
  }, [connection, entryId, loadingTreeEntryId, viewStateScope]);

  if (item.kind === "compaction") {
    const { usage, tokensBefore } = item;
    const billed = usage && (usage.input ?? 0) + (usage.output ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0);
    const cost = usage?.cost?.total ?? 0;
    return (
      <Collapsible className="rounded-md border bg-muted/30 text-sm">
        <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-muted-foreground hover:text-foreground">
          <span>
            {typeof tokensBefore === "number"
              ? `Compacted from ${tokensBefore.toLocaleString("en-US")} tokens`
              : "Context compacted"}
          </span>
          <ChevronRightIcon className="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-90" />
        </CollapsibleTrigger>
        <CollapsibleContent className="min-w-0 space-y-2 border-t px-3 py-2">
          <MessageResponse mode="static">{item.summary}</MessageResponse>
          {!!billed && (
            <p className="text-muted-foreground text-xs">
              {billed.toLocaleString("en-US")} tokens billed{cost >= 0.01 && ` (~$${cost.toFixed(2)})`}
            </p>
          )}
        </CollapsibleContent>
      </Collapsible>
    );
  }

  if (item.kind === "system") {
    const plan = item.plan;
    if (plan)
      return (
        <button
          className="flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left text-sm hover:bg-accent"
          type="button"
          onClick={() =>
            usePiWebUiStore
              .getState()
              .upsertRightPanelTab({ kind: "plan", id: "plan", title: "Plan", plan, revision: 0 })
          }
        >
          <span className="rounded-md bg-muted px-2 py-1 text-xs font-semibold">Plan</span>
          <span className="min-w-0 flex-1 truncate">{plan.title}</span>
          <span aria-hidden>↗</span>
        </button>
      );
    if (item.nudge)
      return (
        <div className="ml-auto flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
          <BellIcon className="size-3.5" />
          {item.text}
        </div>
      );
    if (item.answerQuestion !== undefined)
      return (
        <div
          role="group"
          aria-label="Your answer"
          data-quote-source="User"
          className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-secondary px-4 py-3"
        >
          {item.answerQuestion && <p className="mb-1 text-sm text-muted-foreground">{item.answerQuestion}</p>}
          <p>{item.text}</p>
        </div>
      );
    return (
      <div
        className={cn(
          "mx-auto max-w-xl whitespace-pre-wrap rounded-md border px-3 py-2 text-center text-sm",
          item.tone === "error" && "border-destructive/30 bg-destructive/10 text-destructive",
          item.tone === "success" && "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
          (!item.tone || item.tone === "info") && "bg-muted text-muted-foreground",
        )}
      >
        {item.text}
      </div>
    );
  }

  if (item.kind === "tool") {
    if (isQuestionTool(item.name) && item.state === "output-available") {
      const set = readQuestions(item.outputDetails);
      if (set) return <QuestionCards callId={item.id} questions={set.questions} expired={item.expired} />;
    }
    const expandable = isToolExpandable(item);
    const open = expandable ? (item.open ?? false) : false;

    return (
      <div className="w-full min-w-0">
        <Tool onOpenChange={(nextOpen) => expandable && onToggleTool(item.id, nextOpen)} open={open}>
          <ToolHeader
            collapsible={expandable}
            state={item.state}
            summary={formatToolSummary(item)}
            title={item.name}
            trailing={
              item.name === "bash" && item.exitCode !== undefined ? (
                <span className={cn("font-mono text-xs", item.exitCode !== 0 && "text-destructive")}>
                  Exit {item.exitCode}
                </span>
              ) : undefined
            }
            type={`tool-${item.name}` as `tool-${string}`}
          />
          {expandable && (
            <ToolContent>
              <ToolCallDetails theme={theme} tool={item} />
            </ToolContent>
          )}
        </Tool>
      </div>
    );
  }

  if (reasoningRow) {
    return (
      <Reasoning className="mb-0" isStreaming={Boolean(item.thinking)}>
        <ReasoningTrigger reasoning={item.reasoning} />
        <ReasoningContent data-quote-source="Assistant reasoning">{item.reasoning ?? ""}</ReasoningContent>
      </Reasoning>
    );
  }

  // item.kind === "message" and role is "assistant" (user messages handled by UserMessageView)
  const canCopy = item.text.trim().length > 0 && item.copyable !== false && !item.streaming;

  return (
    <Message
      className={cn(
        canCopy && "relative rounded-lg has-[>[data-slot=dropdown-menu-trigger][data-state=open]]:bg-muted/50",
      )}
      from={item.role}
    >
      {canCopy && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              aria-label="Message actions"
              className="absolute -top-3 right-0 z-10 size-7 rounded-full bg-background shadow-xs transition-opacity [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
              size="icon"
              variant="outline"
            >
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="flex min-w-0 items-center gap-1 rounded-lg">
            <DropdownMenuItem
              aria-label="Add to Chat"
              title="Add to Chat"
              onSelect={() => onQuote({ id: nanoid(), source: "Assistant", text: item.text })}
            >
              <MessageSquarePlusIcon />
              Add to Chat
            </DropdownMenuItem>
            <DropdownMenuItem
              title="Copy as Markdown"
              aria-label="Copy as Markdown"
              onSelect={() => void onCopy(item.text)}
            >
              <CopyIcon />
              Copy as Markdown
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <MessageContent className={cn("w-full", item.streaming && 'after:ml-1 after:animate-pulse after:content-["▋"]')}>
        <div data-quote-source="Assistant">
          <DilHostContext.Provider value={dilHost}>
            <DilRenderer
              components={lensEnabled && !item.streaming ? lensComponents : piComponents}
              isStreaming={Boolean(item.streaming)}
              key={viewStateScope}
              onViewStateChange={(viewState) => {
                const store = usePiWebUiStore.getState();
                if (!viewStateScope || viewStateScope !== store.viewStateScope || store.loadingTreeEntryId !== null)
                  return;
                if (entryId && store.connection === "connected") {
                  pendingViewState.current = null;
                  void store.send("save_dil_view_state", { scope: viewStateScope, entryId, viewState }).catch(() => {});
                } else {
                  pendingViewState.current = { scope: viewStateScope, state: viewState };
                }
              }}
              source={item.text}
              viewState={item.viewState}
            />
          </DilHostContext.Provider>
        </div>
      </MessageContent>
    </Message>
  );
}
