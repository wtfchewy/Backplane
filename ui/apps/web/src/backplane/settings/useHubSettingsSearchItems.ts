import { useEffect, useState } from "react";

import type { SettingsSearchItem } from "~/components/settings/settingsSearch";
import { HUB_SETTINGS_PATHS, type HubSettingsPageId } from "./paths";
import { hubRowId, searchLinesOf, type HubSettingsAnswer } from "@t3tools/backplane/settingsRows";
import { useHubConnection } from "./useHubSettings";

/** Every setting the hub has, for the settings search. The hub's menu carries their words. */
export function useHubSettingsSearchItems(): ReadonlyArray<SettingsSearchItem> {
  const hub = useHubConnection();
  const [items, setItems] = useState<ReadonlyArray<SettingsSearchItem>>([]);
  useEffect(() => {
    if (!hub) return;
    let current = true;
    void hub.call<HubSettingsAnswer>("settings.view").then(
      ({ pages }) => {
        if (!current) return;
        setItems(
          pages.flatMap((page) => {
            const to = HUB_SETTINGS_PATHS[page.id as HubSettingsPageId];
            return to === undefined
              ? []
              : searchLinesOf(page).map((line) => ({
                  id: hubRowId(page.id, line.label),
                  title: line.label,
                  to,
                  searchTerms: [line.terms],
                }));
          }),
        );
      },
      // A search without the hub still finds this device's settings.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [hub]);
  return items;
}
