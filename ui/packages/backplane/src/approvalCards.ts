/** The longer answers to an approval: for some days in its thread, or in its project until taken back. */
import type { HubConnection, HubLineArg } from "./hub.ts";

export interface ApprovalCard {
  readonly approval_id: string;
  readonly status: string;
  readonly scopes: ReadonlyArray<{
    readonly scope: string;
    readonly args: ReadonlyArray<HubLineArg>;
    readonly presets?: ReadonlyArray<{ readonly hours: number; readonly until_ms: number }>;
  }>;
}

export const longerScopesOf = (card: ApprovalCard | undefined) => {
  const scope = (name: string) => card?.scopes.find((held) => held.scope === name);
  const project = scope("this_project")?.args.find(({ k }) => k === "project");
  return {
    presets: scope("until_time")?.presets ?? [],
    /** Its name, "" when the hub has none; null when the project cannot be allowed. */
    project: scope("this_project") ? String(project?.v ?? "") : null,
  };
};

/** How long an approval may be given for; undefined where the hub offers nothing longer. */
export async function readApprovalCard(
  hub: HubConnection,
  request: string,
): Promise<ApprovalCard | undefined> {
  if (!hub.has("approvalcards")) return undefined;
  const { cards } = await hub.call<{ readonly cards: ReadonlyArray<ApprovalCard> }>(
    "approval.cards.get",
  );
  return cards.find((held) => held.approval_id === request);
}

export const allowLonger = (
  hub: HubConnection,
  request: string,
  scope: { readonly scope: string; readonly until_ms?: number },
) => hub.call("approval.cards.act", { id: request, deny: false, ...scope });
