/** Cloning a repository into a project: the hub runs git, and pushes each job's progress. */

export interface CloneRepo {
  readonly name: string;
  readonly value: string;
  readonly description: string;
  readonly private: boolean;
}

export interface CloneRepos {
  readonly repos: ReadonlyArray<CloneRepo>;
  readonly state: string;
  readonly loading: boolean;
  readonly hint: string;
}

/** Where a repository would go, or why it cannot. `same`: the folder is already a clone of it. */
export interface CloneDest {
  readonly ok: boolean;
  readonly error?: string;
  readonly repo?: string;
  readonly destShown?: string;
  readonly defaultParent?: string;
  readonly same?: boolean;
}

export interface CloneJob {
  readonly id: string;
  readonly repo: string;
  readonly state: "running" | "done" | "failed" | "cancelled";
  readonly phase: string;
  readonly pct: number | null;
  readonly detail: string;
  readonly error: string;
  /** The host refused for access, and signing in to GitHub may let it in. */
  readonly signin: boolean;
  readonly notes: ReadonlyArray<string>;
  /** A note the person should read before the project opens. */
  readonly hold: boolean;
  readonly project: string;
}

export interface GithubSignIn {
  readonly state: "" | "starting" | "waiting" | "done" | "failed" | "cancelled";
  readonly code: string;
  readonly url: string;
  readonly error: string;
}

/** The job's id is chosen here, so a fast clone's pushes are known before its start is answered. */
export const newCloneId = (now: number, random: number) =>
  `w${now}-${Math.floor(random * 0xffffffff).toString(36)}`;

/** What a job's pushes say about it, newest wins; a push for another job changes nothing. */
export const withJobPush = (job: CloneJob | null, id: string | null, push: unknown) => {
  const { k, clone } = push as { readonly k?: string; readonly clone?: CloneJob };
  return k === "clone" && clone !== undefined && clone.id === id ? clone : job;
};
