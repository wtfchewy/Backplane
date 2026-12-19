import { formatAppDisplayName, resolveWebAppStageLabel } from "./branding.logic";

export const APP_BASE_NAME = "Backplane";
export const APP_STAGE_LABEL = resolveWebAppStageLabel(import.meta.env.DEV);
export const APP_DISPLAY_NAME = formatAppDisplayName({
  baseName: APP_BASE_NAME,
  stageLabel: APP_STAGE_LABEL,
});
export const APP_VERSION = import.meta.env.APP_VERSION || "0.0.0";
export const DESKTOP_DOWNLOAD_URL = "https://github.com/BackplaneWorks/Backplane/releases";
// Redirects to the App Store or Google Play to match the phone that opens it.
export const MOBILE_APP_URL = "https://github.com/BackplaneWorks/Backplane/releases";
