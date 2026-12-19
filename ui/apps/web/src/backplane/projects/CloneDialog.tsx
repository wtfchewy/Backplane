/** Clones a repository with the hub's git and opens it as a project. */
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ExternalLinkIcon, LockIcon, SearchIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Spinner } from "~/components/ui/spinner";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { waitForProject } from "~/state/entities";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { reason } from "@t3tools/backplane/rpc";
import { useLiveHub } from "../viewers/useHardwareViews";
import {
  type CloneDest,
  type CloneJob,
  type CloneRepos,
  type GithubSignIn,
  newCloneId,
  withJobPush,
} from "@t3tools/backplane/clone";
import { closeCloneDialog, useCloneDialog } from "./cloneDialogStore";

const TYPING_MS = 250;

function CloneForm() {
  const gt = useGT();
  const hub = useLiveHub();
  const environmentId = usePrimaryEnvironmentId();
  const openThread = useNewThreadHandler();
  const request = useCloneDialog((dialog) => dialog.request);
  const [repo, setRepo] = useState(request.repo);
  const [parent, setParent] = useState("");
  const [repos, setRepos] = useState<CloneRepos | null>(null);
  const [dest, setDest] = useState<CloneDest | null>(null);
  const [job, setJob] = useState<CloneJob | null>(null);
  const [signIn, setSignIn] = useState<GithubSignIn | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const jobId = useRef<string | null>(null);

  const finish = async (project: string) => {
    closeCloneDialog();
    const ref = scopeProjectRef(EnvironmentId.make(environmentId ?? ""), ProjectId.make(project));
    await waitForProject(ref);
    await openThread(ref, request.firstMessage ? { prompt: request.firstMessage } : undefined);
  };

  useEffect(() => {
    if (!hub) return;
    return hub.onPush((push) => {
      const said = push as { readonly k?: string; readonly signin?: GithubSignIn };
      if (said.k === "clone.signin" && said.signin) setSignIn(said.signin);
      if (said.k === "clone.repos") {
        hub.call<CloneRepos>("clone.repos", { q: repo, limit: 30 }).then(setRepos, () => undefined);
      }
      setJob((current) => withJobPush(current, jobId.current, push));
    });
  }, [hub, repo]);

  useEffect(() => {
    if (!hub) return;
    let current = true;
    const due = setTimeout(() => {
      hub.call<CloneRepos>("clone.repos", { q: repo, limit: 30 }).then(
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

  // A clone with nothing to read opens by itself.
  const finished = job?.state === "done" && !job.hold ? job.project : null;
  const openFinished = useRef(finish);
  useEffect(() => {
    openFinished.current = finish;
  });
  useEffect(() => {
    if (finished) void openFinished.current(finished);
  }, [finished]);

  const run = (id: string, asked: Promise<CloneJob> | undefined) => {
    jobId.current = id;
    setProblem(null);
    asked?.then(
      (started) => {
        // Trying again is a new job.
        jobId.current = started.id;
        setJob((held) => (held?.id === started.id && held.state !== "running" ? held : started));
      },
      (error: unknown) => setProblem(reason(error)),
    );
  };
  const start = () => {
    const id = newCloneId(Date.now(), Math.random());
    const asked = { id, repo: repo.trim(), parent: parent.trim(), thread: false };
    run(id, hub?.call<CloneJob>("clone.start", asked));
  };
  const askSignIn = (extra: Record<string, boolean> = {}) =>
    hub
      ?.call<GithubSignIn>("clone.signin", extra)
      .then(setSignIn, (error: unknown) => setProblem(reason(error)));

  const running = job?.state === "running";
  const waiting = signIn?.state === "waiting" || signIn?.state === "starting";
  const said = problem ?? (repo.trim() && dest && !dest.ok ? dest.error : null);

  if (job && job.state !== "cancelled") {
    return (
      <>
        <DialogHeader>
          <DialogTitle className="truncate">{job.repo}</DialogTitle>
          <DialogDescription>
            {job.state === "failed" ? gt`Could not clone` : job.phase}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-3 text-sm">
            {running ? (
              <div
                role="progressbar"
                aria-label={job.phase}
                aria-valuemin={0}
                aria-valuemax={100}
                {...(job.pct === null ? {} : { "aria-valuenow": job.pct })}
                className="h-1.5 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width]"
                  style={{ width: `${job.pct ?? 8}%` }}
                />
              </div>
            ) : null}
            {job.detail ? (
              <p className="truncate text-xs text-muted-foreground tabular-nums">{job.detail}</p>
            ) : null}
            {job.error ? (
              <p role="alert" className="text-destructive-foreground">
                {job.error}
              </p>
            ) : null}
            {job.notes.map((note) => (
              <p key={note} className="text-muted-foreground">
                {note}
              </p>
            ))}
            {problem ? (
              <p role="alert" className="text-destructive-foreground">
                {problem}
              </p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter>
          {running ? (
            <Button
              variant="outline"
              onClick={() =>
                hub
                  ?.call<CloneJob>("clone.cancel", { id: job.id })
                  .then(setJob, (error: unknown) => setProblem(reason(error)))
              }
            >
              {gt`Cancel`}
            </Button>
          ) : job.state === "failed" ? (
            <>
              <Button variant="outline" onClick={() => setJob(null)}>
                {gt`Back`}
              </Button>
              {job.signin ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setJob(null);
                    void askSignIn();
                  }}
                >
                  {gt`Sign in to GitHub`}
                </Button>
              ) : null}
              <Button
                onClick={() => run(job.id, hub?.call<CloneJob>("clone.retry", { id: job.id }))}
              >
                {gt`Try again`}
              </Button>
            </>
          ) : (
            <Button onClick={() => void finish(job.project)}>{gt`Open project`}</Button>
          )}
        </DialogFooter>
      </>
    );
  }

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (dest?.ok) start();
      }}
    >
      <DialogHeader>
        <DialogTitle>{gt`Clone from Git`}</DialogTitle>
        <DialogDescription>
          {dest?.ok && dest.destShown
            ? dest.same
              ? gt`Already cloned in ${{ path: dest.destShown }}`
              : gt`Into ${{ path: dest.destShown }}`
            : gt`Paste an address, or pick one of your repositories.`}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4">
          <Label className="flex flex-col items-start gap-2">
            {gt`Repository`}
            <Input
              autoFocus
              spellCheck={false}
              placeholder={gt`owner/name or a Git address`}
              value={repo}
              onChange={(event) => setRepo(event.target.value)}
            />
          </Label>
          {waiting ? (
            <div className="flex flex-col gap-3 rounded-lg border p-3 text-sm">
              {signIn.code ? (
                <>
                  <p>{gt`Enter this code on GitHub:`}</p>
                  <p className="text-center font-mono text-xl tracking-widest select-all">
                    {signIn.code}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      render={<a href={signIn.url} target="_blank" rel="noopener noreferrer" />}
                    >
                      <ExternalLinkIcon />
                      {gt`Open GitHub`}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void askSignIn({ cancel: true })}
                    >
                      {gt`Cancel`}
                    </Button>
                  </div>
                </>
              ) : (
                <Spinner className="size-4" />
              )}
            </div>
          ) : repos && repos.repos.length > 0 ? (
            <div className="-mx-2 flex max-h-64 flex-col overflow-y-auto" role="listbox">
              {repos.repos.map((found) => (
                <button
                  key={found.value}
                  type="button"
                  role="option"
                  aria-selected={repo === found.value}
                  className="flex flex-col rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-accent"
                  onClick={() => setRepo(found.value)}
                >
                  <span className="flex items-center gap-1.5">
                    <span className="truncate">{found.name}</span>
                    {found.private ? (
                      <LockIcon
                        aria-label={gt`Private`}
                        className="size-3 shrink-0 text-muted-foreground"
                      />
                    ) : null}
                  </span>
                  {found.description ? (
                    <span className="truncate text-xs text-muted-foreground">
                      {found.description}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : repos?.loading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <SearchIcon className="size-4" />
              {gt`Looking for your repositories…`}
            </p>
          ) : repos?.hint ? (
            <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
              {repos.hint}
              {repos.state === "signedout" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => void askSignIn()}
                >
                  {gt`Sign in to GitHub`}
                </Button>
              ) : null}
            </div>
          ) : null}
          {signIn?.state === "failed" ? (
            <p role="alert" className="text-sm text-destructive-foreground">
              {signIn.error}
            </p>
          ) : null}
          <Label className="flex flex-col items-start gap-2">
            {gt`Folder to put it in`}
            <Input
              spellCheck={false}
              placeholder={dest?.defaultParent}
              value={parent}
              onChange={(event) => setParent(event.target.value)}
            />
          </Label>
          {said ? (
            <p role="alert" className="text-sm text-destructive-foreground">
              {said}
            </p>
          ) : null}
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={closeCloneDialog}>
          {gt`Cancel`}
        </Button>
        <Button type="submit" disabled={!dest?.ok}>
          {dest?.same ? gt`Add project` : gt`Clone`}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CloneDialogHost() {
  const open = useCloneDialog((state) => state.open);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeCloneDialog()}>
      <DialogPopup className="sm:max-w-lg">{open ? <CloneForm /> : null}</DialogPopup>
    </Dialog>
  );
}
