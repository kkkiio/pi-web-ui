import type { GitStatusResult } from "../types";
import type { RightPanelSlice, StoreSlice } from "./types";

let gitDiffRequest = 0;

export const createRightPanelSlice: StoreSlice<RightPanelSlice> = (set, get) => ({
  rightPanelTabs: [],
  activeRightPanelTabId: null,
  rightPanelVisible: false,
  rightPanelHasOpened: false,

  upsertRightPanelTab: (tab, replaceId) => {
    set((state) => {
      const tabs = state.rightPanelTabs.filter((candidate) => candidate.id !== replaceId || candidate.id === tab.id);
      const rightPanelTabs = tabs.some((candidate) => candidate.id === tab.id)
        ? tabs.map((candidate) => (candidate.id === tab.id ? tab : candidate))
        : [...tabs, tab];
      const activate = !replaceId || state.activeRightPanelTabId === replaceId;
      return {
        activeRightPanelTabId: activate ? tab.id : state.activeRightPanelTabId,
        rightPanelHasOpened: true,
        rightPanelTabs,
        rightPanelVisible: replaceId ? state.rightPanelVisible : true,
      };
    });
  },

  openGitDiff: async () => {
    const request = ++gitDiffRequest;
    const status = get().gitStatus;
    get().upsertRightPanelTab({
      id: "git-diff",
      kind: "git-diff",
      title: "Changes",
      branch: status?.branch ?? null,
      isRepo: status?.isRepo,
      loading: true,
      updatedAt: Date.now(),
      error: undefined,
    });
    try {
      const result = (await get().send("get_git_status")) as GitStatusResult;
      if (request !== gitDiffRequest || !get().rightPanelTabs.some(({ id }) => id === "git-diff")) return;
      set((state) => ({
        gitStatus: result,
        rightPanelTabs: state.rightPanelTabs.map((tab) =>
          tab.kind === "git-diff"
            ? {
                ...tab,
                branch: result.branch,
                files: result.files,
                isRepo: result.isRepo,
                loading: false,
                updatedAt: Date.now(),
              }
            : tab,
        ),
      }));
    } catch (error) {
      if (request !== gitDiffRequest || !get().rightPanelTabs.some(({ id }) => id === "git-diff")) return;
      set((state) => ({
        rightPanelTabs: state.rightPanelTabs.map((tab) =>
          tab.kind === "git-diff"
            ? {
                ...tab,
                branch: status?.branch ?? null,
                isRepo: status?.isRepo,
                error: error instanceof Error ? error.message : "Failed to load git diff",
                loading: false,
                updatedAt: Date.now(),
              }
            : tab,
        ),
      }));
    }
  },

  refreshRightPanelTab: (tab) => {
    if (tab.kind === "plan")
      set((state) => ({
        rightPanelTabs: state.rightPanelTabs.map((t) => (t.kind === "plan" ? { ...t, revision: t.revision + 1 } : t)),
      }));
    if (tab.kind === "git-diff") void get().openGitDiff();
  },

  closeRightPanelTab: (id) => {
    set((state) => {
      const index = state.rightPanelTabs.findIndex((tab) => tab.id === id);
      const rightPanelTabs = state.rightPanelTabs.filter((tab) => tab.id !== id);
      const activeRightPanelTabId =
        state.activeRightPanelTabId !== id
          ? state.activeRightPanelTabId && rightPanelTabs.some((tab) => tab.id === state.activeRightPanelTabId)
            ? state.activeRightPanelTabId
            : (rightPanelTabs[0]?.id ?? null)
          : (rightPanelTabs[index]?.id ?? rightPanelTabs[index - 1]?.id ?? null);
      return { activeRightPanelTabId, rightPanelTabs, rightPanelVisible: rightPanelTabs.length > 0 };
    });
  },

  setActiveRightPanelTabId: (activeRightPanelTabId) => set({ activeRightPanelTabId }),
  toggleRightPanelVisible: () => set((state) => ({ rightPanelVisible: !state.rightPanelVisible })),
});
