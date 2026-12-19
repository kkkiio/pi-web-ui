import { type DilViewState, readDilViewState } from "@kkkiio/dil-core";

export const DIL_VIEW_STATE_ENTRY = "pi-web-ui:dil-view-state";

/** A saved interaction associated with one assistant message in Pi's session tree. */
export type DilViewStateEntry = Readonly<{ messageEntryId: string; viewState: DilViewState }>;

/** Return the latest valid card snapshot for each message on the supplied Pi branch. */
export function collectDilViewStates(
  entries: readonly { type: string; customType?: string; data?: unknown }[],
): Map<string, DilViewState> {
  const states = new Map<string, DilViewState>();
  for (const entry of entries) {
    if (entry.type !== "custom" || entry.customType !== DIL_VIEW_STATE_ENTRY) continue;
    const data = entry.data as Partial<DilViewStateEntry> | undefined;
    if (typeof data?.messageEntryId !== "string" || !data.messageEntryId) continue;
    const state = readDilViewState(data.viewState);
    if (state) states.set(data.messageEntryId, state);
  }
  return states;
}
