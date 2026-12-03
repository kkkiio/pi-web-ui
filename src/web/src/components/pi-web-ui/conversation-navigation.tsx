import { ArrowUpToLineIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useStickToBottomContext } from "use-stick-to-bottom";
import { ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Button } from "@/components/ui/button";
import type { ChatItem } from "../../core/types";
import { ConversationOutline } from "./conversation-outline";

const NAVIGATION_BUTTON = "pointer-events-auto size-11 rounded-full bg-background shadow-xs";
const GROUP_SELECTOR = '[data-process-group="open"]';
const HEADING_SELECTOR = ':scope > button[data-slot="collapsible-trigger"]';

/** Provides navigation to the current process group, latest message, and conversation outline. */
export function ConversationNavigation({ items }: { items: ChatItem[] }) {
  const { scrollRef, contentRef, stopScroll } = useStickToBottomContext();
  const [groupStart, setGroupStart] = useState<HTMLButtonElement | null>(null);

  useEffect(() => {
    const scroll = scrollRef.current;
    const content = contentRef.current;
    if (!scroll || !content) return;

    const headings = new Map<Element, HTMLButtonElement>();
    const updateGroupStart = () => {
      const top = scroll.getBoundingClientRect().top;
      for (const [group, heading] of headings) {
        if (heading.getBoundingClientRect().bottom <= top && group.getBoundingClientRect().bottom > top) {
          setGroupStart(heading);
          return;
        }
      }
      setGroupStart(null);
    };
    const visibility = new IntersectionObserver(updateGroupStart, { root: scroll });

    const observeGroups = () => {
      visibility.disconnect();
      headings.clear();
      for (const group of content.querySelectorAll(GROUP_SELECTOR)) {
        const heading = group.querySelector<HTMLButtonElement>(HEADING_SELECTOR);
        if (!heading) continue;

        headings.set(group, heading);
        visibility.observe(group);
        visibility.observe(heading);
      }
      updateGroupStart();
    };
    const changes = new MutationObserver((records) => {
      if (records.some((record) => record.type === "attributes" || record.target === content)) observeGroups();
    });
    changes.observe(content, { childList: true, subtree: true, attributeFilter: ["data-process-group"] });
    observeGroups();

    return () => {
      changes.disconnect();
      visibility.disconnect();
    };
  }, [scrollRef, contentRef]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto grid max-w-3xl grid-cols-[1fr_auto_1fr] items-center px-4">
      <div className="col-start-2 flex">
        <ConversationScrollButton className={NAVIGATION_BUTTON} />
      </div>
      <div className="col-start-3 flex items-center justify-self-end gap-2">
        {groupStart && (
          <Button
            aria-label="Jump to group start"
            className={NAVIGATION_BUTTON}
            onClick={() => {
              const scroll = scrollRef.current;
              if (!scroll || !groupStart.isConnected) return;

              stopScroll();
              groupStart.focus({ preventScroll: true });
              scroll.scrollTo({
                top: scroll.scrollTop + groupStart.getBoundingClientRect().top - scroll.getBoundingClientRect().top,
                behavior: "instant",
              });
            }}
            size="icon"
            title="Jump to group start"
            type="button"
            variant="outline"
          >
            <ArrowUpToLineIcon className="size-4" />
          </Button>
        )}
        <ConversationOutline className={NAVIGATION_BUTTON} items={items} />
      </div>
    </div>
  );
}
