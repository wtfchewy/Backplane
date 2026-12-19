import { T, useGT } from "gt-react";

import { SettingsRow, SettingsSection } from "~/components/settings/settingsLayout";
import { Button } from "~/components/ui/button";
import { openReportDialog } from "./report";

export function ReportSection() {
  const gt = useGT();
  return (
    <SettingsSection title={gt`Feedback`}>
      <SettingsRow
        title={gt`Report a problem or suggest a change`}
        description={gt`Opens a GitHub issue you review first, or starts a thread that does it.`}
        control={
          <Button size="sm" variant="outline" onClick={openReportDialog}>
            <T>Report…</T>
          </Button>
        }
      />
    </SettingsSection>
  );
}
