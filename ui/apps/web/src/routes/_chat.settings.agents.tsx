import { createFileRoute } from "@tanstack/react-router";

import { GrantsSection } from "../backplane/settings/GrantsSection";
import { HubSettingsPanel } from "../backplane/settings/HubSettingsPanel";

export const Route = createFileRoute("/_chat/settings/agents")({
  component: () => <HubSettingsPanel page="agents" after={<GrantsSection />} />,
});
