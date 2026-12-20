import { BellIcon, BellRingIcon, ListChecksIcon, XIcon } from "lucide-react";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePiWebUiStore } from "../../core/store";
import type { ChatSubmitStatus, CommandAction, ConnectionState } from "../../core/types";
import { ComposerStats } from "./composer-stats";
import { PromptAttachmentButton, PromptAttachmentPreview } from "./prompt-attachments";
import { useSlashCommands } from "./slash-commands";
import { type TranscriptQuote, TranscriptQuotePreview } from "./transcript-quote";

function NudgeButton() {
  const nudge = usePiWebUiStore((s) => s.nudge);
  const disabled = usePiWebUiStore(
    (s) => s.compaction?.status === "running" || s.connection !== "connected" || s.loadingTreeEntryId !== null,
  );
  if (!nudge) return null;
  const label = nudge.pending ? "Update requested" : "Ask for an update";
  const send = async () => {
    const store = usePiWebUiStore.getState();
    try {
      await store.send("nudge", { token: nudge.token });
    } catch (err) {
      store.setError(err instanceof Error ? err.message : "Could not nudge Pi");
      await store.requestConversationSync();
    }
  };
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          className="rounded-full"
          aria-label={label}
          disabled={disabled || nudge.pending}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void send()}
        >
          {nudge.pending ? <BellRingIcon /> : <BellIcon />}
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={5}>{label}</TooltipContent>
    </Tooltip>
  );
}
type ChatInputProps = {
  commands: CommandAction[];
  planEnabled: boolean;
  connection: ConnectionState;
  quotes: TranscriptQuote[];
  onEditQuote: (id: string, comment: string) => void;
  onRemoveQuote: (id: string) => void;
  viewingHistory: boolean;
  disabled?: boolean;
  chatStatus: ChatSubmitStatus;
  value: string;
  onSubmit: (opts: { text: string; files?: unknown[] }) => Promise<void>;
  onAbort: () => void;
  onValueChange: (value: string) => void;
};

export function ChatInput({
  commands,
  planEnabled,
  connection,
  quotes,
  onEditQuote,
  onRemoveQuote,
  viewingHistory,
  disabled,
  chatStatus,
  value,
  onSubmit,
  onAbort,
  onValueChange,
}: ChatInputProps) {
  const busy = chatStatus === "submitted" || chatStatus === "streaming";
  const canSubmit = !disabled && connection === "connected" && !busy;

  const slash = useSlashCommands(value, onValueChange, commands, planEnabled, canSubmit);
  if (viewingHistory) {
    return (
      <footer className="shrink-0 bg-background/95 px-4 py-3">
        <div className="mx-auto w-full max-w-3xl text-center text-muted-foreground text-sm py-4">Viewing history</div>
      </footer>
    );
  }

  return (
    <footer className="shrink-0 bg-background/95 px-4 py-3">
      <div className="relative mx-auto w-full max-w-3xl">
        {slash.menu}
        <PromptInput
          accept="image/*"
          className="rounded-2xl border bg-card shadow-sm"
          globalDrop={!disabled}
          multiple
          onSubmit={({ text, files }) => onSubmit({ text: slash.planning ? `/plan ${text}` : text, files })}
          onSubmitCapture={(event) => {
            if (!canSubmit || slash.handleSubmit()) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        >
          <TranscriptQuotePreview quotes={quotes} onEdit={onEditQuote} onRemove={onRemoveQuote} />
          <PromptAttachmentPreview />
          {slash.planning && (
            <button
              type="button"
              aria-label="Remove Plan command"
              title="Remove Plan command"
              onClick={slash.removePlan}
              className="ml-3 mt-3 inline-flex items-center gap-1.5 self-start rounded-lg bg-primary/10 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/15"
            >
              <ListChecksIcon className="size-3.5" />
              Plan
              <XIcon className="size-3 opacity-70" />
            </button>
          )}
          <PromptInputBody>
            <PromptInputTextarea
              aria-label="Message Pi"
              disabled={disabled}
              className="min-h-20 resize-none"
              {...slash.inputProps}
              onKeyDown={(event) => {
                slash.handleKey(event);
                if (!canSubmit && event.key === "Enter" && !event.shiftKey) event.preventDefault();
              }}
              placeholder={slash.planning ? "What would you like to plan?" : ""}
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools>
              <PromptAttachmentButton />
            </PromptInputTools>
            <div className="flex items-center gap-2">
              {busy && <NudgeButton />}
              <PromptInputSubmit
                className="rounded-full"
                disabled={disabled || connection !== "connected" || (!busy && slash.planning && !slash.text.trim())}
                onMouseDown={(event) => {
                  if (slash.menu && !busy) event.preventDefault();
                }}
                onStop={onAbort}
                status={chatStatus}
              />
            </div>
          </PromptInputFooter>
        </PromptInput>
        <ComposerStats />
      </div>
    </footer>
  );
}
