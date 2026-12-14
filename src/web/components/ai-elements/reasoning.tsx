"use client";

import { useControllableState } from "@radix-ui/react-use-controllable-state";
import { cjk } from "@streamdown/cjk";
import { code } from "@streamdown/code";
import { createMathPlugin } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";
import { BrainIcon, ChevronRightIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { createContext, memo, useContext, useEffect, useMemo, useRef } from "react";
import { Streamdown } from "streamdown";
import { useStickToBottom } from "use-stick-to-bottom";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

import { Shimmer } from "./shimmer";

interface ReasoningContextValue {
  isStreaming: boolean;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  duration: number | undefined;
}

const ReasoningContext = createContext<ReasoningContextValue | null>(null);

export const useReasoning = () => {
  const context = useContext(ReasoningContext);
  if (!context) {
    throw new Error("Reasoning components must be used within Reasoning");
  }
  return context;
};

export type ReasoningProps = ComponentProps<typeof Collapsible> & {
  isStreaming?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  duration?: number;
};

const MS_IN_S = 1000;

export const Reasoning = memo(
  ({
    className,
    isStreaming = false,
    open,
    defaultOpen = false,
    onOpenChange,
    duration: durationProp,
    children,
    ...props
  }: ReasoningProps) => {
    const [isOpen, setIsOpen] = useControllableState<boolean>({
      defaultProp: defaultOpen,
      onChange: onOpenChange,
      prop: open,
    });
    const [duration, setDuration] = useControllableState<number | undefined>({
      defaultProp: undefined,
      prop: durationProp,
    });

    const startTimeRef = useRef<number | null>(null);

    // Track when streaming starts and compute duration
    useEffect(() => {
      if (isStreaming) {
        if (startTimeRef.current === null) {
          startTimeRef.current = Date.now();
        }
      } else if (startTimeRef.current !== null) {
        setDuration(Math.ceil((Date.now() - startTimeRef.current) / MS_IN_S));
        startTimeRef.current = null;
      }
    }, [isStreaming, setDuration]);

    const contextValue = useMemo(
      () => ({ duration, isOpen, isStreaming, setIsOpen }),
      [duration, isOpen, isStreaming, setIsOpen],
    );

    return (
      <ReasoningContext.Provider value={contextValue}>
        <Collapsible className={cn("not-prose mb-2", className)} onOpenChange={setIsOpen} open={isOpen} {...props}>
          {children}
        </Collapsible>
      </ReasoningContext.Provider>
    );
  },
);

export function reasoningPreview(text: string, streaming: boolean) {
  const line = streaming
    ? text
        .split(/(?<=\n)[\t ]*\r?\n(?:[\t ]*\r?\n)*/)
        .map((paragraph) =>
          paragraph
            .match(/^([^\r\n]*)\r?\n/)?.[1]
            ?.replaceAll("**", "")
            .trim(),
        )
        .filter(Boolean)
        .at(-1)
    : text.trimStart().split(/\r?\n/, 1)[0]?.replaceAll("**", "").trim();
  return line || undefined;
}

export type ReasoningTriggerProps = ComponentProps<typeof CollapsibleTrigger> & {
  reasoning?: string;
  getThinkingMessage?: (isStreaming: boolean, duration?: number) => ReactNode;
};

const defaultGetThinkingMessage = (isStreaming: boolean, duration?: number) => {
  if (isStreaming || duration === 0) {
    return <Shimmer duration={1}>Thinking...</Shimmer>;
  }
  if (duration === undefined) {
    return <span className="shrink-0">Thought for a few seconds</span>;
  }
  return (
    <span className="shrink-0">
      Thought for {duration} {duration === 1 ? "second" : "seconds"}
    </span>
  );
};

export const ReasoningTrigger = memo(
  ({
    className,
    children,
    reasoning = "",
    getThinkingMessage = defaultGetThinkingMessage,
    ...props
  }: ReasoningTriggerProps) => {
    const { isStreaming, isOpen, duration } = useReasoning();
    const preview = !isOpen && reasoningPreview(reasoning, isStreaming);

    return (
      <CollapsibleTrigger
        className={cn(
          "flex w-full min-w-0 items-center gap-2 rounded-sm py-1 text-left text-muted-foreground text-sm transition-colors hover:text-foreground",
          className,
        )}
        {...props}
      >
        {children ?? (
          <>
            <BrainIcon className="size-4 shrink-0" />
            <span className="flex min-w-0 flex-1 items-center gap-2">
              {getThinkingMessage(isStreaming, duration)}
              {preview && <span className="min-w-0 truncate text-muted-foreground/80"> · {preview}</span>}
            </span>
            <ChevronRightIcon className={cn("size-4 shrink-0 transition-transform", isOpen && "rotate-90")} />
          </>
        )}
      </CollapsibleTrigger>
    );
  },
);

export type ReasoningContentProps = ComponentProps<typeof CollapsibleContent> & {
  children: string;
};

const streamdownPlugins = { cjk, code, math: createMathPlugin({ singleDollarTextMath: true }), mermaid };

export const ReasoningContent = memo(({ className, children, ...props }: ReasoningContentProps) => {
  const { isStreaming } = useReasoning();
  const { contentRef, scrollRef, scrollToBottom } = useStickToBottom({ initial: false, resize: "instant" });

  useEffect(() => {
    if (isStreaming) void scrollToBottom({ animation: "instant" });
  }, [isStreaming, scrollToBottom]);

  return (
    <CollapsibleContent
      className={cn(
        "mt-2 max-h-[min(24rem,60vh)] overflow-x-hidden overflow-y-hidden overscroll-contain pr-2 text-sm data-[state=open]:overflow-y-auto",
        "data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-top-2 data-[state=open]:slide-in-from-top-2 text-muted-foreground outline-none data-[state=closed]:animate-out data-[state=open]:animate-in",
        className,
      )}
      ref={scrollRef}
      {...props}
    >
      <div ref={contentRef}>
        <Streamdown controls={false} plugins={streamdownPlugins}>
          {children}
        </Streamdown>
      </div>
    </CollapsibleContent>
  );
});

Reasoning.displayName = "Reasoning";
ReasoningTrigger.displayName = "ReasoningTrigger";
ReasoningContent.displayName = "ReasoningContent";
