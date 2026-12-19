import { createFileRoute } from "@tanstack/react-router";

import { HubSettingsPanel } from "../backplane/settings/HubSettingsPanel";

export const Route = createFileRoute("/_chat/settings/editors")({
  component: () => <HubSettingsPanel page="editors" />,
});
