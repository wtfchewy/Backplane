/** The longer answers to an approval: for some days in its thread, or in its project until taken back. */
import {
  allowLonger,
  type ApprovalCard,
  longerScopesOf,
  readApprovalCard,
} from "@t3tools/backplane/approvalCards";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { Button } from "../../../components/ui/Button";
import * as Dialog from "../../../components/ui/Dialog";
import { useHub } from "../../settings/hub/useHub";
import { showRefusal } from "./refused";

export function LongerApprovals(props: {
  readonly environmentId: EnvironmentId;
  readonly request: string;
  readonly disabled: boolean;
}) {
  const gt = useGT();
  const hub = useHub(props.environmentId);
  const [card, setCard] = useState<ApprovalCard | undefined>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub how long this approval may be given for
  useEffect(() => {
    if (!hub) return;
    let current = true;
    void readApprovalCard(hub, props.request).then(
      (found) => {
        if (current) setCard(found);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [hub, props.request]);
  const { presets, project } = longerScopesOf(card);
  if (!hub || (presets.length === 0 && project === null)) return null;
  const allow = (scope: { readonly scope: string; readonly until_ms?: number }) =>
    void allowLonger(hub, props.request, scope).catch(
      showRefusal(gt`Could not answer this request`),
    );
  const choose = () =>
    void Dialog.choose(gt`Allow for longer`, [
      ...presets.map(({ hours, until_ms }) => ({
        text:
          hours <= 24
            ? gt`In this thread for ${{ hours }} hours`
            : gt`In this thread for ${{ days: Math.round(hours / 24) }} days`,
        onPress: () => allow({ scope: "until_time", until_ms }),
      })),
      ...(project === null
        ? []
        : [
            {
              text: project
                ? gt`In ${{ project }} until I revoke it`
                : gt`In this project until I revoke it`,
              onPress: () => allow({ scope: "this_project" }),
            },
          ]),
    ]);
  return (
    <View>
      <Button
        label={gt`Allow for longer…`}
        tone="text"
        fullWidth
        disabled={props.disabled}
        onPress={choose}
      />
    </View>
  );
}
