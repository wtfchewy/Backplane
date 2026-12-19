import { overflowNavigationTabs } from "../layout/workspace/navigation-tab-order";
import {
  NAVIGATION_TAB_ICONS,
  WORKSPACE_TAB_LABELS,
  useNavigationTabOrder,
  useHiddenNavigationTabs,
} from "../layout/workspace/navigation-tabs";
import { currentWorkspaceSelections } from "../layout/workspace/workspace-selection-store";
import { rememberedSettingsPage } from "../layout/workspace/workspace-tab-navigation";
import { useSelectWorkspaceTab } from "../layout/workspace/useSelectWorkspaceTab";
import {
  useWorkspaceTabControls,
  useWorkspaceTabsSelector,
} from "../layout/workspace/WorkspaceTabsContext";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { EmptyState } from "../../components/ui/EmptyState";
import { useNavigation, useNavigationState } from "@react-navigation/native";
import type { EnvironmentId } from "@t3tools/contracts";
import { use, type ComponentProps } from "react";
import { View } from "react-native";
import { useNativeColumnLayoutMetrics } from "../../native/native-layout-metrics";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useSavedRemoteConnections } from "../../state/use-remote-environment-registry";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsSection, SettingsSidebarContext } from "./components/SettingsSection";
import { SettingsScreen } from "./components/SettingsScreen";
import type { SettingsPageTarget } from "./components/settings-page-targets";
import { useSettingsEnvironmentMenu } from "./components/SettingsEnvironmentFilterHeader";
import { hubPageKey, hubPageRows } from "./hub/hubPages";
import { useHubSettingsMenus } from "./hub/useHub";
import { useSettingsEnvironmentFilter, type SettingsTarget } from "./settings-environment-filter";
import { openSettings } from "./settings-navigation";
import { filterSettingsSections } from "./settings-search";
import { usePaneRole } from "../../components/ui/Pane";
import { useGT, useMessages } from "gt-react-native";

export function SettingsRouteScreen() {
  const list = useSettingsListPlacement();
  return <SettingsListScreen sidebar={list.sidebar} selected={list.selected} />;
}

/** The Settings list inside a workspace shell that draws its bar, title and search itself. */
export function WorkspaceSettingsList() {
  const list = useSettingsListPlacement();
  return (
    <SettingsSidebarContext value={list.sidebar ? { selected: list.selected } : null}>
      <View className="flex-1 bg-screen">
        <SettingsListContent />
      </View>
    </SettingsSidebarContext>
  );
}

function useSettingsListPlacement() {
  const sidebar = usePaneRole() === "sidebar";
  // The page open beside the list: the route right above the Settings tab's route. While
  // another tab is open this list stays mounted, hidden, and must keep showing the page Settings
  // reopens on; otherwise returning shows it unselected for a frame before the page arrives.
  const selected = useNavigationState((state) => {
    const list = state.routes.findIndex((route) => route.name === "Settings");
    return list < 0
      ? rememberedSettingsPage(currentWorkspaceSelections())
      : settingsPageKey(state.routes[list + 1]);
  });
  return { sidebar, selected };
}

/** The open page as its row knows it: every page of every hub is one route. */
function settingsPageKey(
  route: { readonly name: string; readonly params?: object | undefined } | undefined,
): string | null {
  if (route?.name !== "SettingsHubPage") return route?.name ?? null;
  const { environmentId, page } = route.params as {
    readonly environmentId: EnvironmentId;
    readonly page: string;
  };
  return hubPageKey(environmentId, page);
}

export function SettingsListScreen(props: {
  readonly sidebar: boolean;
  readonly selected: string | null;
}) {
  const gt = useGT();
  const workspace = useWorkspaceTabControls();
  const settingsQuery = useWorkspaceTabsSelector((state) => state.tabs.settings.query);
  const environmentMenu = useSettingsEnvironmentMenu();
  return (
    <SettingsSidebarContext value={props.sidebar ? { selected: props.selected } : null}>
      <View className="flex-1 bg-screen">
        <SettingsScreen
          title={gt`Settings`}
          workspaceRoot={props.sidebar}
          menus={[environmentMenu]}
          search={
            workspace
              ? {
                  value: settingsQuery ?? "",
                  onChangeText: (query) =>
                    workspace.dispatch({ type: "query", tab: "settings", query }),
                  placeholder: gt`Search settings`,
                }
              : undefined
          }
        >
          <SettingsListContent />
        </SettingsScreen>
      </View>
    </SettingsSidebarContext>
  );
}

type SettingsListRow = ComponentProps<typeof SettingsRow> & {
  readonly id: string;
  readonly terms?: readonly string[];
};

interface SettingsListSection {
  readonly title?: string;
  readonly rows: readonly SettingsListRow[];
}

function SettingsListContent() {
  const gt = useGT();
  const m = useMessages();
  // UIKit's scroll-edge material takes the scroll view's own color; like the chat list, match
  // the sidebar's surface so the bar doesn't darken over content at rest.
  // Grouped cards only lift off the screen surface; the drawer is as dark as they are.
  const listSurface = use(SettingsSidebarContext) ? "bg-drawer" : "bg-screen";
  const insets = useSafeAreaInsets();
  // UIKit insets the scroll view by its column's safe area, which this context can report as 0.
  const bottomSafeArea = useNativeColumnLayoutMetrics()?.safeArea.bottom ?? insets.bottom;
  const workspace = useWorkspaceTabControls();
  const query = useWorkspaceTabsSelector((state) => state.tabs.settings.query) ?? "";
  const overflowRows = useOverflowRows();
  const hubSections = useHubSections();
  const indexSections = useSettingsIndexSections();
  const sections = filterSettingsSections(
    [{ rows: overflowRows }, ...hubSections, ...indexSections],
    query,
    m,
  );

  return (
    <View collapsable={false} className="flex-1">
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        className={`flex-1 ${listSurface}`}
        contentContainerClassName="gap-4 px-5 pt-4"
        contentContainerStyle={{
          // The workspace's clearance keeps the last row above its search field and keyboard.
          paddingBottom:
            Math.max(Math.max(bottomSafeArea, 18) + 18, workspace?.bottomClearance ?? 0) -
            bottomSafeArea,
        }}
      >
        {sections.length ? (
          sections.map((section, index) => (
            <SettingsSection key={section.title ?? `untitled-${index}`} title={section.title}>
              {section.rows.map(({ id, terms: _terms, ...row }) => (
                <SettingsRow key={id} {...row} />
              ))}
            </SettingsSection>
          ))
        ) : (
          <EmptyState
            variant="plain"
            title={gt`No results`}
            detail={gt`No settings match “${{ query: query.trim() }}”.`}
          />
        )}
      </ScrollView>
    </View>
  );
}

/** The paired hubs, and the settings each connected one keeps for itself. */
function useHubSections(): SettingsListSection[] {
  const gt = useGT();
  const { savedConnectionsById } = useSavedRemoteConnections();
  const { selectedTargets } = useSettingsEnvironmentFilter();
  const pagesOf = useHubPageSections(selectedTargets);
  return [
    {
      rows: [
        {
          id: "SettingsEnvironments",
          icon: "desktopcomputer",
          label: gt`Hubs`,
          value: `${Object.keys(savedConnectionsById).length}`,
          target: "SettingsEnvironments",
        },
        {
          id: "SettingsNotifications",
          icon: "bell",
          label: gt`Notifications on this device`,
          target: "SettingsNotifications",
        },
      ],
    },
    ...pagesOf,
  ];
}

function useHubPageSections(targets: readonly SettingsTarget[]): SettingsListSection[] {
  const navigation = useNavigation();
  const menus = useHubSettingsMenus(targets.map((target) => target.environmentId));
  return targets.flatMap(({ environmentId, label }) => {
    const rows = hubPageRows(environmentId, menus.get(environmentId) ?? []);
    return rows.length === 0
      ? []
      : [
          {
            title: label,
            rows: rows.map(({ page, ...row }) => ({
              ...row,
              pageKey: row.id,
              onPress: () => openSettings(navigation, "SettingsHubPage", { environmentId, page }),
            })),
          },
        ];
  });
}

function useSettingsIndexSections(): SettingsListSection[] {
  const gt = useGT();
  const page = (
    target: SettingsPageTarget,
    icon: SettingsListRow["icon"],
    label: string,
  ): SettingsListRow => ({ id: target, icon, label, target });
  return [
    {
      title: gt`This device`,
      rows: [
        page("SettingsOrganization", "gearshape", gt`General`),
        page("SettingsAppearance", "paintbrush", gt`Appearance`),
        page("SettingsThreadRows", "text.alignleft", gt`Thread rows`),
        page("SettingsFollowUp", "bubble.left.and.bubble.right", gt`Chat`),
        page("SettingsNavigation", "line.3.horizontal", gt`Navigation tabs`),
        page("SettingsKeyboard", "keyboard", gt`Keyboard`),
      ],
    },
    {
      rows: [
        page("SettingsProjectOverview", "folder", gt`Projects`),
        page("SettingsArchive", "archivebox", gt`Archive`),
        page("SettingsAbout", "info.circle", gt`About`),
      ],
    },
  ];
}

function useOverflowRows(): SettingsListRow[] {
  const m = useMessages();
  const order = useNavigationTabOrder();
  const hidden = useHiddenNavigationTabs();
  const selectTab = useSelectWorkspaceTab();
  return overflowNavigationTabs(order, hidden).map((tab) => ({
    id: tab,
    icon: NAVIGATION_TAB_ICONS[tab],
    label: m(WORKSPACE_TAB_LABELS[tab]),
    onPress: () => selectTab(tab),
  }));
}
