import { useHubSettingsSearchItems } from "../../backplane/settings/useHubSettingsSearchItems";
import { DEVICE_SETTINGS_SEARCH_ITEMS } from "./settingsSearch";

/** What a settings search can find: this device's own rows and the hub's. */
export function useAvailableSettingsSearchItems() {
  const hubItems = useHubSettingsSearchItems();
  return [...DEVICE_SETTINGS_SEARCH_ITEMS, ...hubItems];
}
