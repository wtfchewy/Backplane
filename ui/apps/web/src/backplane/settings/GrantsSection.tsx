/** What the person allowed for longer than one request, to take back. */
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import { SettingsRow, SettingsSection } from "~/components/settings/settingsLayout";
import { Button } from "~/components/ui/button";

import { momentOf } from "../notices/lines";
import { showRefusal } from "../threads/failed";
import { useHubConnection } from "./useHubSettings";

export interface Grant {
  readonly id: string;
  readonly tool: string;
  readonly scope: string;
  readonly thread_title?: string | null;
  readonly project_name?: string | null;
  readonly status: "active" | "expired" | "revoked";
  readonly created_at_ms: number;
  readonly expires_at_ms?: number | null;
}

interface Grants {
  readonly grants: ReadonlyArray<Grant>;
}

export function GrantsSection() {
  const gt = useGT();
  const hub = useHubConnection();
  const [grants, setGrants] = useState<ReadonlyArray<Grant>>([]);
  const [busy, setBusy] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the permissions from the hub on each connection
  useEffect(() => {
    if (!hub?.has("approvalcards")) return;
    let current = true;
    void hub.call<Grants>("approval.grants.get").then(
      (answer) => {
        if (current) setGrants(answer.grants);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [hub]);
  const active = grants.filter((grant) => grant.status === "active");
  if (!hub?.has("approvalcards")) return null;
  const revoke = async (id: string) => {
    setBusy(id);
    await hub
      .call<Grants>("approval.grants.revoke", { id })
      .then((answer) => setGrants(answer.grants), showRefusal(gt`Could not revoke this`));
    setBusy(null);
  };
  return (
    <SettingsSection title={gt`Saved permissions`}>
      {active.length === 0 ? (
        <SettingsRow
          title={gt`Nothing is allowed ahead of time`}
          description={gt`When you allow a tool for longer than one request, it is listed here.`}
        />
      ) : (
        active.map((grant) => (
          <SettingsRow
            key={grant.id}
            title={grant.tool}
            description={[
              grant.scope === "this_project"
                ? gt`In ${{ project: grant.project_name || gt`its project` }}`
                : gt`In the thread ${{ thread: grant.thread_title || gt`it was asked in` }}`,
              grant.expires_at_ms
                ? gt`until ${{ when: momentOf(grant.expires_at_ms) }}`
                : gt`until you revoke it`,
            ].join(", ")}
            control={
              <Button
                variant="outline"
                size="sm"
                disabled={busy === grant.id}
                onClick={() => void revoke(grant.id)}
              >
                {gt`Revoke`}
              </Button>
            }
          />
        ))
      )}
    </SettingsSection>
  );
}
