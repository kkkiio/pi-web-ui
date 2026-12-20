import { ANSWER_TYPE, CREATE_PLAN_TOOL, PLAN_TYPE } from "../../../../../extensions/question-protocol.ts";
import type { RpcEvent, StateSyncPayload, WsEvent } from "../types";
import type { PiWebUiStore } from "./types";

export function dispatchPiEvent(store: PiWebUiStore, data: WsEvent) {
  const payload = data.payload ?? {};
  if (data.event === "nudge_state") {
    store.setNudge((payload as Pick<StateSyncPayload, "nudge">).nudge ?? null);
    return;
  }
  if (data.event === "state_sync") {
    store.applyStateSync(payload as StateSyncPayload);
    return;
  }
  if (data.event === "webui_state") {
    store.applyWebUiState(payload);
    return;
  }

  const event = { type: data.event, ...payload } as RpcEvent;
  switch (event.type) {
    case "plans_changed": {
      const tab = store.rightPanelTabs.find((t) => t.kind === "plan");
      if (tab) store.refreshRightPanelTab(tab);
      break;
    }
    case "agent_start":
      store.applyAgentStart();
      break;
    case "agent_end":
      store.applyAgentEnd();
      break;
    case "turn_end":
    case "session_tree": {
      const plan = store.rightPanelTabs.find((t) => t.kind === "plan");
      if (plan) store.refreshRightPanelTab(plan);
      void store.requestConversationSync({ debounce: true });
      store.requestGitStatusRefresh({ debounce: true });
      break;
    }
    case "message_start":
      store.applyMessageStart(event);
      break;
    case "message_update":
      store.applyMessageUpdate(event);
      break;
    case "message_end":
      if (
        event.message?.customType === ANSWER_TYPE ||
        event.message?.customType === PLAN_TYPE ||
        event.message?.toolName === CREATE_PLAN_TOOL
      )
        void store.requestConversationSync({ debounce: true });
      store.applyMessageEnd(event);
      break;
    case "tool_execution_start":
      store.applyToolExecutionStart(event);
      break;
    case "tool_execution_update":
      store.applyToolExecutionUpdate(event);
      break;
    case "tool_execution_end":
      store.applyToolExecutionEnd(event);
      break;
    case "session_before_compact":
      store.setCompaction({ status: "running" });
      break;
    case "session_compact":
      store.setCompaction(null);
      store.setLastUsage(null);
      void store.requestConversationSync({ debounce: true });
      break;
    case "session_compact_failed":
      store.setCompaction({ status: event.aborted ? "cancelled" : "failed", message: event.errorMessage });
      void store.requestConversationSync({ debounce: true });
      break;
    case "extension_ui_request":
      if (event.id && event.method) {
        store.setDialog({
          id: event.id,
          method: event.method,
          title: event.title,
          message: event.message as string | undefined,
          options: event.options,
          timeout: event.timeout,
          placeholder: event.placeholder,
          prefill: event.prefill,
        });
      }
      break;
    case "extension_error":
      store.addSystemMessage(`Extension error: ${event.error || "Unknown error"}`, "error");
      break;
    case "session_name":
    case "session_info_changed":
      store.setSessionName(event.name || "Pi Web UI");
      break;
    case "auth_changed":
      store.setAuthEnabled(Boolean(event.enabled));
      break;
    case "model_select":
      if (event.model) store.setCurrentModel(event.model);
      // The context window travels with the model, so occupancy has to be re-read.
      void store.requestConversationSync({ debounce: true });
      break;
    default:
      break;
  }
}
