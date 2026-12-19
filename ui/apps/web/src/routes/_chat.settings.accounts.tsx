import { createFileRoute } from "@tanstack/react-router";

import { AccountsSection } from "../backplane/settings/AccountsSection";
import { HubSettingsPanel } from "../backplane/settings/HubSettingsPanel";

export const Route = createFileRoute("/_chat/settings/accounts")({
  component: () => <HubSettingsPanel page="accounts" before={<AccountsSection />} />,
});
