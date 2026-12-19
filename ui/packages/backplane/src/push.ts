export type PushAction = "commit_push" | "commit_push_pr";

/** A first push of a large repository takes git minutes. */
export const PUSH_TIMEOUT_MS = 300_000;

/** The hub answers with git's lines: `commit: …`, `push: …` and `pr: <url>`. */
export function pushOutcome(text: string): {
  readonly lines: string;
  readonly pullRequest: string | null;
} {
  const lines = text.split("\n").map((line) => line.trim());
  const pullRequest = lines.find((line) => /^pr: https?:\/\//u.test(line))?.slice(4) ?? null;
  return {
    lines: lines.filter((line) => line && !line.startsWith("pr:")).join("\n"),
    pullRequest,
  };
}

/**
 * Which step stopped, from the same lines: the last begins `error: <step>: …`. A pull request the
 * branch already has is not a failure, so its address comes back instead.
 */
export function pushFailure(text: string): {
  readonly step: "commit" | "push" | "pr" | null;
  readonly reason: string;
  readonly pullRequest: string | null;
} {
  const match = /^error: (commit|push|pr): ([\s\S]*)$/mu.exec(text);
  if (!match) return { step: null, reason: text, pullRequest: null };
  const step = match[1] as "commit" | "push" | "pr";
  const reason = match[2]!.trim();
  return {
    step,
    reason,
    pullRequest:
      step === "pr" && /already exists/u.test(reason)
        ? (/https?:\/\/\S+/u.exec(reason)?.[0] ?? null)
        : null,
  };
}

const GIT_STEP: Readonly<Record<"commit" | "push" | "pr", string>> = {
  commit: "Could not commit",
  push: "Could not push",
  pr: "Pushed, but could not create the pull request",
};

/** The hub's note of a git action in a chat (`commit_push: commit: …`), as a sentence. */
export function gitNote(text: string): string {
  const action = /^(?:commit|push|create_pr|commit_push|commit_push_pr|init): (?=\S)/u.exec(text);
  if (!action) return text;
  const lines = text.slice(action[0].length);
  const failed = pushFailure(lines);
  if (failed.step && !failed.pullRequest) return `${GIT_STEP[failed.step]}: ${failed.reason}`;
  const { pullRequest } = pushOutcome(lines);
  if (failed.pullRequest || pullRequest) {
    return `Pull request ready: ${failed.pullRequest ?? pullRequest}`;
  }
  const commit = /^commit: (?!nothing to commit)(.+)$/mu.exec(lines)?.[1];
  const branch = /^push: (\S+)/mu.exec(lines)?.[1];
  if (branch) return commit ? `Committed ${commit} and pushed ${branch}` : `Pushed ${branch}`;
  return commit ? `Committed ${commit}` : lines;
}
