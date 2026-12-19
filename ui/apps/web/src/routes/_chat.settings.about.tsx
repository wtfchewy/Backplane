import { createFileRoute } from "@tanstack/react-router";

import { ReportSection } from "../backplane/report/ReportSection";
import { HubSettingsPanel } from "../backplane/settings/HubSettingsPanel";

export const Route = createFileRoute("/_chat/settings/about")({
  component: () => <HubSettingsPanel page="about" after={<ReportSection />} />,
});
