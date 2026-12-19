/** What the person allowed for longer than one request, to take back. */
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT, useLocale } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { Button } from "../../../components/ui/Button";
import * as Dialog from "../../../components/ui/Dialog";
import { ListRowLayout } from "../../../components/ui/ListRowLayout";
import { SettingsSection } from "../components/SettingsSection";
import { useHub } from "./useHub";

interface Grant {
  readonly id: string;
  readonly tool: string;
  readonly scope: string;
  readonly thread_title?: string | null;
  readonly project_name?: string | null;
  readonly status: "active" | "expired" | "revoked";
  readonly expires_at_ms?: number | null;
}

interface Grants {
  readonly grants: ReadonlyArray<Grant>;
}

export function HubGrants({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const locale = useLocale();
  const hub = useHub(environmentId);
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
  if (!hub?.has("approvalcards")) return null;
  const active = grants.filter((grant) => grant.status === "active");
  const revoke = async (id: string) => {
    setBusy(id);
    try {
      setGrants((await hub.call<Grants>("approval.grants.revoke", { id })).grants);
    } catch (cause) {
      Dialog.alert(
        gt`Could not revoke this`,
        cause instanceof Error ? cause.message : String(cause),
      );
    }
    setBusy(null);
  };
  return (
    <SettingsSection
      title={gt`Saved permissions`}
      footer={gt`When you allow a tool for longer than one request, it is listed here.`}
    >
      {active.length === 0 ? (
        <ListRowLayout label={gt`Nothing is allowed ahead of time`} />
      ) : (
        active.map((grant, index) => (
          <View key={grant.id} className={index > 0 ? "border-t border-border-subtle" : undefined}>
            <ListRowLayout
              label={grant.tool}
              description={[
                grant.scope === "this_project"
                  ? gt`In ${{ project: grant.project_name || gt`its project` }}`
                  : gt`In the thread ${{ thread: grant.thread_title || gt`it was asked in` }}`,
                grant.expires_at_ms
                  ? gt`until ${{
                      when: new Date(grant.expires_at_ms).toLocaleString(locale, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }),
                    }}`
                  : gt`until you revoke it`,
              ].join(", ")}
              accessory={
                <Button
                  size="compact"
                  label={gt`Revoke`}
                  disabled={busy === grant.id}
                  onPress={() => void revoke(grant.id)}
                />
              }
            />
          </View>
        ))
      )}
    </SettingsSection>
  );
}
