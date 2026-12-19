import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { DIL_SYSTEM_PROMPT } from "@kkkiio/dil-core/prompt";

export interface DilPromptController {
  activate(): void;
  deactivate(): void;
  readonly active: boolean;
}

export function createDilPrompt(pi: ExtensionAPI): DilPromptController {
  let dispose: (() => void) | null = null;

  return {
    get active() {
      return dispose !== null;
    },

    activate() {
      if (dispose) return;
      dispose = pi.on("before_agent_start", async (event) => {
        event.systemPromptOptions.sections.dil = DIL_SYSTEM_PROMPT;
      });
    },

    deactivate() {
      dispose?.();
      dispose = null;
    },
  };
}
