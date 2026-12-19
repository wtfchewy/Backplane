import { describe, expect, it } from "vite-plus/test";
import {
  enabledNavigationTabs,
  resolveHiddenNavigationTabs,
  resolveNavigationTabOrder,
} from "./navigation-tab-order";
import { initialWorkspaceTabsState, workspaceTabsReducer } from "./workspace-tabs-state";

describe("workspace root navigation", () => {
  it("retains separate queries and positions across tabs, and cancels only the current search", () => {
    let state = initialWorkspaceTabsState();
    state = workspaceTabsReducer(state, { type: "scroll", tab: "threads", offset: 640 });
    state = workspaceTabsReducer(state, { type: "search" });
    state = workspaceTabsReducer(state, { type: "query", query: "keyboard" });
    state = workspaceTabsReducer(state, { type: "scroll", tab: "threads", offset: 160 });
    state = workspaceTabsReducer(state, { type: "expand" });
    state = workspaceTabsReducer(state, { type: "select", tab: "usage" });
    state = workspaceTabsReducer(state, { type: "scroll", tab: "settings", offset: 240 });
    state = workspaceTabsReducer(state, { type: "search", tab: "settings" });
    state = workspaceTabsReducer(state, { type: "query", query: "navigation", tab: "settings" });
    state = workspaceTabsReducer(state, { type: "select", tab: "threads" });
    expect(state.tabs.threads).toMatchObject({
      query: "keyboard",
      scrollOffset: 160,
      searchMode: "expanded",
    });
    state = workspaceTabsReducer(state, { type: "cancel" });
    expect(state.tabs.threads).toMatchObject({
      query: "",
      scrollOffset: 640,
      searchMode: "resting",
    });
    expect(state.tabs.settings).toMatchObject({
      query: "navigation",
      scrollOffset: 240,
      searchMode: "active",
    });
  });
});

it("ignores a saved tab that no longer exists", () => {
  const saved = ["issues", "usage", "pullRequests", "threads"];
  expect(resolveNavigationTabOrder(saved)).toEqual(["usage", "threads"]);
  expect(resolveHiddenNavigationTabs(["issues", "usage"])).toEqual(["usage"]);
  expect(enabledNavigationTabs(saved, ["issues"])).toEqual(["usage", "threads"]);
});
