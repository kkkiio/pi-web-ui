import { CornerDownLeftIcon, ListChecksIcon } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { CommandAction } from "../../core/types";

const planCommand = { name: "plan", desc: "Plan a change before implementation", icon: ListChecksIcon };
type Command = CommandAction | typeof planCommand;

export function useSlashCommands(
  value: string,
  onChange: (value: string) => void,
  commands: CommandAction[],
  planEnabled: boolean,
  canRun: boolean,
) {
  const input = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const planning = planEnabled && value.startsWith("/plan ");
  const text = planning ? value.slice(6) : value;
  const query = /^\/([a-z-]*)$/i.exec(value)?.[1]?.toLowerCase();
  const choices: Command[] = canRun ? [...commands] : [];
  if (planEnabled) choices.unshift(planCommand);
  const matches = open && query !== undefined ? choices.filter((c) => c.name.startsWith(query)) : [];
  const current = matches[active] ?? matches[0];
  const selectedId = current ? `${listId}-${current.name}` : undefined;
  useEffect(() => {
    if (selectedId) document.getElementById(selectedId)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  function choose(command: Command) {
    setOpen(false);
    if ("action" in command) {
      onChange("");
      void command.action();
    } else {
      onChange("/plan ");
      input.current?.focus();
    }
  }
  function removePlan() {
    onChange(text);
    input.current?.focus();
  }
  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      event.shiftKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    )
      return;
    if (planning && event.key === "Backspace" && event.currentTarget.selectionEnd === 0) {
      event.preventDefault();
      removePlan();
      return;
    }
    if (!current || event.currentTarget.selectionStart !== value.length) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        setActive((matches.indexOf(current) + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
        break;
      case "Escape":
        event.preventDefault();
        setOpen(false);
        break;
      case "Tab":
      case "Enter":
        event.preventDefault();
        choose(current);
        break;
    }
  }
  const menu = current && (
    <div
      role="listbox"
      aria-label="Slash commands"
      id={listId}
      className="absolute bottom-full left-0 z-40 mb-2 max-h-[min(48dvh,24rem)] w-full overflow-y-auto overscroll-contain rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-lg"
    >
      {matches.map((command, i) => {
        const Icon = command.icon;
        return (
          <button
            type="button"
            key={command.name}
            role="option"
            tabIndex={-1}
            id={`${listId}-${command.name}`}
            aria-selected={command === current}
            onMouseDown={(e) => e.preventDefault()}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse") setActive(i);
            }}
            onClick={() => choose(command)}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm",
              command === current && "bg-accent text-accent-foreground",
            )}
          >
            <Icon className="size-4 shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-3">
              <span className="w-24 shrink-0 font-medium">/{command.name}</span>
              <span className="text-xs text-muted-foreground sm:text-sm">{command.desc}</span>
            </span>
            {command === current && <CornerDownLeftIcon className="size-3.5 text-muted-foreground" />}
          </button>
        );
      })}
    </div>
  );
  return {
    planning,
    text,
    menu,
    removePlan,
    handleKey,
    handleSubmit() {
      if (current) {
        choose(current);
        return true;
      }
      return planning && !text.trim();
    },
    inputProps: {
      ref: input,
      value: text,
      "aria-autocomplete": "list" as const,
      "aria-controls": current ? listId : undefined,
      "aria-activedescendant": selectedId,
      onFocus: () => {
        setActive(0);
        setOpen(true);
      },
      onBlur: () => setOpen(false),
      onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => {
        setActive(0);
        setOpen(true);
        onChange((planning ? "/plan " : "") + event.currentTarget.value);
      },
    },
  };
}
