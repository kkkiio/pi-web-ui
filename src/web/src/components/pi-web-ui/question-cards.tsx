import { ArrowUp, Check, CircleHelp } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type Question, questionKey } from "../../../../../extensions/question-protocol.ts";
import { usePiWebUiStore } from "../../core/store";

export function QuestionCards({
  callId,
  questions,
  expired,
}: {
  callId: string;
  questions: Question[];
  expired?: boolean;
}) {
  return (
    <div className="grid gap-3">
      {questions.map((question, index) => (
        <QuestionCard
          key={questionKey(callId, index)}
          callId={callId}
          index={index}
          question={question}
          expired={expired}
        />
      ))}
    </div>
  );
}

function QuestionCard({
  callId,
  index,
  question,
  expired,
}: {
  callId: string;
  index: number;
  question: Question;
  expired?: boolean;
}) {
  const key = questionKey(callId, index);
  const answer = usePiWebUiStore((s) => s.answers.get(key));
  const pending = usePiWebUiStore((s) => s.pendingAnswers.has(key));
  const scope = usePiWebUiStore((s) => s.viewStateScope);
  const connected = usePiWebUiStore((s) => s.connection === "connected");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const busy = pending || sending;
  async function submit(value: string, approve = false) {
    if (!value.trim() || busy || !connected) return;
    setSending(true);
    setError("");
    const store = usePiWebUiStore.getState();
    try {
      await store.send("answer_question", {
        scope,
        action: question.approval ? (approve ? "approve" : "request_changes") : undefined,
        toolCallId: callId,
        questionIndex: index,
        answer: value.trim(),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send answer.");
    } finally {
      await store.requestConversationSync();
      setSending(false);
    }
  }
  if (expired && !answer) return <p className="text-sm text-muted-foreground">{question.question}</p>;
  return (
    <section aria-label={question.question} className="min-w-0 rounded-2xl border bg-card p-4 text-sm shadow-sm">
      <div className="flex items-start gap-2 font-medium">
        {answer ? (
          <Check className="size-4 shrink-0 text-emerald-600" />
        ) : (
          <CircleHelp className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        )}
        <span className="break-words">{question.question}</span>
      </div>
      {answer ? (
        <p className="mt-2 whitespace-pre-wrap break-words pl-6 text-muted-foreground">{answer}</p>
      ) : (
        <fieldset disabled={busy || !connected} className="mt-3 grid min-w-0 gap-1">
          {question.options?.map((option, i) => (
            <button
              key={option}
              type="button"
              aria-label={option}
              onClick={() => void submit(option, true)}
              className="flex min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 first:bg-muted"
            >
              <span className="text-xs tabular-nums text-muted-foreground">{i + 1}</span>
              <span className="min-w-0 break-words">{option}</span>
              {i === 0 && !question.approval && (
                <span className="ml-auto text-xs text-muted-foreground">Recommended</span>
              )}
            </button>
          ))}
          <form
            className="mt-1 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(text);
            }}
          >
            <Input
              aria-label="Your answer"
              placeholder={
                question.approval ? "Describe changes…" : question.options?.length ? "Other answer…" : "Your answer…"
              }
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Button type="submit" size="icon" aria-label="Send answer" disabled={!text.trim()}>
              <ArrowUp />
            </Button>
          </form>
          {busy && (
            <span role="status" className="text-xs text-muted-foreground">
              Sending…
            </span>
          )}
          {error && (
            <span role="alert" className="text-destructive">
              {error}
            </span>
          )}
        </fieldset>
      )}
    </section>
  );
}
