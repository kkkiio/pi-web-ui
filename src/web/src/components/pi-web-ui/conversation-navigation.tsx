import { ConversationScrollButton } from "@/components/ai-elements/conversation";
import type { ChatItem } from "../../core/types";
import { ConversationOutline } from "./conversation-outline";

const NAVIGATION_BUTTON = "pointer-events-auto size-11 rounded-full bg-background shadow-xs";

/** Provides navigation to the latest message and conversation outline. */
export function ConversationNavigation({ items }: { items: ChatItem[] }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto grid max-w-3xl grid-cols-[1fr_auto_1fr] items-center px-4">
      <div className="col-start-2 flex">
        <ConversationScrollButton className={NAVIGATION_BUTTON} />
      </div>
      <div className="col-start-3 flex items-center justify-self-end gap-2">
        <ConversationOutline className={NAVIGATION_BUTTON} items={items} />
      </div>
    </div>
  );
}
