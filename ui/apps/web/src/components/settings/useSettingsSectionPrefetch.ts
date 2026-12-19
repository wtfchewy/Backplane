import { useRouter } from "@tanstack/react-router";

import type { SettingsPath } from "./settingsSearch";

/** Loads a settings section's code on hover or focus. */
export function useSettingsSectionPrefetch() {
  const router = useRouter();
  return (to: SettingsPath) => void router.preloadRoute({ to });
}
