import {
  formatSubagentDisplayTitle,
  subagentCardPreview,
} from "@t3tools/client-runtime/state/subagent-display";
import { isActiveSubagentStatus, promptTitle } from "@t3tools/client-runtime/state/subagentRuntime";
import {
  orchestrationV2SubagentDisplayStatus,
  type OrchestrationV2Subagent,
} from "@t3tools/contracts";
import { mSource, msg } from "gt-react-native";

import type { MessageResolver } from "../../i18n/messages";

export type SubagentRowTone = "working" | "completed" | "failed" | "stopped";

export interface SubagentRowPresentation {
  readonly title: string;
  readonly detail: string | null;
  readonly statusLabel: string;
  readonly tone: SubagentRowTone;
  readonly live: boolean;
}

function rowTitle(
  subagent: Pick<OrchestrationV2Subagent, "title" | "prompt">,
  resolve: MessageResolver,
): string {
  const title = subagent.title?.trim();
  if (title) return formatSubagentDisplayTitle(title);
  const prompt = subagent.prompt.trim();
  if (prompt.length === 0) return resolve(msg("Subagent"));
  return promptTitle(prompt);
}

function rowTone(status: OrchestrationV2Subagent["status"]): SubagentRowTone {
  if (isActiveSubagentStatus(status)) return "working";
  if (status === "completed") return "completed";
  if (status === "failed") return "failed";
  return "stopped";
}

function rowStatusLabel(
  status: OrchestrationV2Subagent["status"],
  resolve: MessageResolver,
): string {
  switch (status) {
    case "pending":
    case "running":
      return resolve(msg({ context: "agent status" })`Working`);
    case "waiting":
      return resolve(msg({ context: "agent status" })`Waiting`);
    case "idle":
      return resolve(msg({ context: "agent status" })`Idle`);
    case "completed":
      return resolve(msg({ context: "agent status" })`Completed`);
    case "failed":
      return resolve(msg({ context: "agent status" })`Failed`);
    case "cancelled":
      return resolve(msg({ context: "agent status" })`Cancelled`);
    case "interrupted":
      return resolve(msg({ context: "agent status" })`Interrupted`);
  }
}

export function resolveSubagentRowPresentation(
  subagent: Pick<
    OrchestrationV2Subagent,
    "title" | "prompt" | "status" | "parked" | "progress" | "result"
  >,
  resolve: MessageResolver = mSource,
): SubagentRowPresentation {
  const live = isActiveSubagentStatus(subagent.status);
  return {
    title: rowTitle(subagent, resolve),
    detail: subagentCardPreview(subagent),
    statusLabel: rowStatusLabel(orchestrationV2SubagentDisplayStatus(subagent), resolve),
    tone: rowTone(subagent.status),
    live,
  };
}
