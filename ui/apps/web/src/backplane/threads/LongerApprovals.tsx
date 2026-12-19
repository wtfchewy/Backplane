/** The longer answers to an approval: for some days in this thread, or in the project until taken back. */
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import { MenuItem, MenuSeparator } from "~/components/ui/menu";

import {
  allowLonger,
  longerScopesOf,
  readApprovalCard,
  type ApprovalCard,
} from "@t3tools/backplane/approvalCards";
import { useLiveHub } from "../viewers/useHardwareViews";
import { showRefusal } from "./failed";

export function LongerApprovals(props: { readonly request: string; readonly separated: boolean }) {
  const gt = useGT();
  const hub = useLiveHub();
  const [card, setCard] = useState<ApprovalCard | undefined>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub how long this approval may be given for, when its menu opens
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
  if (presets.length === 0 && project === null) return null;
  const allow = (scope: { readonly scope: string; readonly until_ms?: number }) =>
    hub &&
    void allowLonger(hub, props.request, scope).catch(
      showRefusal(gt`Could not answer this request`),
    );
  return (
    <>
      {props.separated ? <MenuSeparator /> : null}
      {presets.map(({ hours, until_ms }) => (
        <MenuItem key={hours} onClick={() => allow({ scope: "until_time", until_ms })}>
          {hours <= 24
            ? gt`Allow in this thread for ${{ hours }} hours`
            : gt`Allow in this thread for ${{ days: Math.round(hours / 24) }} days`}
        </MenuItem>
      ))}
      {project === null ? null : (
        <MenuItem onClick={() => allow({ scope: "this_project" })}>
          {project
            ? gt`Allow in ${{ project }} until I revoke it`
            : gt`Allow in this project until I revoke it`}
        </MenuItem>
      )}
    </>
  );
}
