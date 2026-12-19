import assert from "node:assert/strict";
import test from "node:test";
import { collectDilViewStates, DIL_VIEW_STATE_ENTRY } from "./dil-view-state.ts";

test("each card restores the last valid edit on its own branch", () => {
  const edit = (messageEntryId: string, choice: string) => ({
    type: "custom",
    customType: DIL_VIEW_STATE_ENTRY,
    data: { messageEntryId, viewState: { root: { choice } } },
  });
  const shared = [edit("first", "A"), edit("second", "B")];
  const branch = collectDilViewStates([
    ...shared,
    edit("first", "C"),
    { ...edit("first", "D"), customType: "other" },
    { type: "custom", customType: DIL_VIEW_STATE_ENTRY, data: { messageEntryId: "second", viewState: { root: [] } } },
  ]);
  assert.deepEqual(branch.get("first"), { root: { choice: "C" } });
  assert.deepEqual(branch.get("second"), { root: { choice: "B" } });
  assert.deepEqual(collectDilViewStates(shared).get("first"), { root: { choice: "A" } });
});
