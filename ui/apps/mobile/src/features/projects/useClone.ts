/** A clone the hub runs: what it has said of it, and what the person can do about it. */
import {
  newCloneId,
  withJobPush,
  type CloneDest,
  type CloneJob,
  type CloneRepos,
  type GithubSignIn,
} from "@t3tools/backplane/clone";
import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { useEffect, useRef, useState } from "react";

const TYPING_MS = 250;
const REPOS_SHOWN = 30;

const readRepos = (hub: HubConnection, repo: string) =>
  hub.call<CloneRepos>("clone.repos", { q: repo, limit: REPOS_SHOWN });

export function useClone(hub: HubConnection | undefined, repo: string, parent: string) {
  const [repos, setRepos] = useState<CloneRepos | null>(null);
  const [dest, setDest] = useState<CloneDest | null>(null);
  const [job, setJob] = useState<CloneJob | null>(null);
  const [signIn, setSignIn] = useState<GithubSignIn | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const jobId = useRef<string | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the hub's pushes about this clone, the repositories and the sign-in
  useEffect(() => {
    if (!hub) return;
    // A connection that was away missed what was said meanwhile.
    if (jobId.current !== null) {
      hub.call<CloneJob>("clone.status", { id: jobId.current }).then(setJob, () => undefined);
    }
    return hub.onPush((push) => {
      const said = push as { readonly k?: string; readonly signin?: GithubSignIn };
      if (said.k === "clone.signin" && said.signin) setSignIn(said.signin);
      if (said.k === "clone.repos") readRepos(hub, repo).then(setRepos, () => undefined);
      setJob((current) => withJobPush(current, jobId.current, push));
    });
  }, [hub, repo]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub about what is typed, once the typing rests
  useEffect(() => {
    if (!hub) return;
    let current = true;
    const due = setTimeout(() => {
      readRepos(hub, repo).then(
        (found) => current && setRepos(found),
        () => undefined,
      );
      hub.call<CloneDest>("clone.dest", { repo: repo.trim(), parent: parent.trim() }).then(
        (found) => current && setDest(found),
        () => undefined,
      );
    }, TYPING_MS);
    return () => {
      current = false;
      clearTimeout(due);
    };
  }, [hub, repo, parent]);

  const fail = (error: unknown) => setProblem(reason(error));
  const run = (id: string, asked: Promise<CloneJob> | undefined) => {
    jobId.current = id;
    setProblem(null);
    asked?.then((started) => {
      // Trying again is a new job.
      jobId.current = started.id;
      setJob((held) => (held?.id === started.id && held.state !== "running" ? held : started));
    }, fail);
  };
  return {
    repos,
    dest,
    job,
    signIn,
    problem,
    start: () => {
      const id = newCloneId(Date.now(), Math.random());
      const asked = { id, repo: repo.trim(), parent: parent.trim(), thread: false };
      run(id, hub?.call<CloneJob>("clone.start", asked));
    },
    retry: (failed: CloneJob) =>
      run(failed.id, hub?.call<CloneJob>("clone.retry", { id: failed.id })),
    cancel: (running: CloneJob) =>
      void hub?.call<CloneJob>("clone.cancel", { id: running.id }).then(setJob, fail),
    back: () => {
      jobId.current = null;
      setJob(null);
      setProblem(null);
    },
    askSignIn: (extra: Readonly<Record<string, boolean>> = {}) =>
      void hub?.call<GithubSignIn>("clone.signin", extra).then(setSignIn, fail),
  };
}
