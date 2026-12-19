/** A project's name, icon and colour, and taking it off the list: what the hub keeps of one. */
import { useGT } from "gt-react";
import { Trash2Icon } from "lucide-react";
import { createElement, useEffect, useState } from "react";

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
import { lucideIconByName } from "~/lib/lucideIconByName";
import { cn } from "~/lib/utils";
import { readLocalApi } from "~/localApi";
import { useProjects } from "~/state/entities";
import { liveHub } from "@t3tools/backplane/connection";
import { projectIconColorName } from "@t3tools/backplane/map";
import { reason } from "@t3tools/backplane/rpc";
import { closeProjectDialog, useProjectDialog } from "./projectDialogStore";

interface Badges {
  readonly colors: ReadonlyArray<{ readonly name: string; readonly css: string }>;
  readonly icons: ReadonlyArray<string>;
}

const OPTION =
  "flex size-8 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-border";

const label = (name: string) => name.charAt(0).toUpperCase() + name.slice(1).replaceAll("-", " ");

function ProjectForm({ projectId }: { readonly projectId: string }) {
  const gt = useGT();
  const project = useProjects().find((candidate) => candidate.id === projectId);
  const [badges, setBadges] = useState<Badges | null>(null);
  const [name, setName] = useState(project?.title ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let shown = true;
    liveHub()
      ?.call<Badges>("badge.list", {})
      .then(
        (list) => shown && setBadges(list),
        (error: unknown) => shown && setProblem(reason(error)),
      );
    return () => {
      shown = false;
    };
  }, []);

  const act = async (action: string, extra: Record<string, string> = {}) => {
    const hub = liveHub();
    if (!hub) {
      setProblem(gt`Backplane is not connected.`);
      return false;
    }
    setBusy(true);
    setProblem(null);
    let done = true;
    try {
      await hub.call("project.act", { project: projectId, action, ...extra });
    } catch (error) {
      setProblem(reason(error));
      done = false;
    }
    setBusy(false);
    return done;
  };

  const save = async () => {
    const title = name.trim();
    if (!title || busy) return;
    if (title === project?.title || (await act("rename", { title }))) closeProjectDialog();
  };
  const remove = async () => {
    const confirmed = await readLocalApi()?.dialogs.confirm(
      gt`Remove "${{ project: project?.title ?? "" }}" from Backplane? Its files stay on disk.`,
      { variant: "destructive" },
    );
    if (confirmed && (await act("remove"))) closeProjectDialog();
  };

  const icon = project?.projectIcon?.kind === "lucide" ? project.projectIcon : null;
  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>{gt`Project`}</DialogTitle>
        <DialogDescription className="truncate">{project?.workspaceRoot}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-5">
          <Label className="flex flex-col items-start gap-2">
            {gt`Name`}
            <Input autoFocus value={name} onChange={(event) => setName(event.target.value)} />
          </Label>
          {badges ? (
            <>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-sm font-medium">
                  {gt`Icon`}
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void act("pick")}
                  >
                    {gt`Pick for me`}
                  </Button>
                </div>
                <div className="-ml-1 flex flex-wrap gap-0.5">
                  {badges.icons.map((option) => {
                    const Glyph = lucideIconByName(option);
                    return Glyph ? (
                      <button
                        key={option}
                        type="button"
                        aria-label={label(option)}
                        aria-pressed={icon?.name === option}
                        disabled={busy}
                        className={OPTION}
                        onClick={() => void act("icon", { value: option })}
                      >
                        {createElement(Glyph, { className: "size-4" })}
                      </button>
                    ) : null;
                  })}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">{gt`Color`}</span>
                <div className="-ml-1 flex flex-wrap gap-0.5">
                  {badges.colors.map((option) => (
                    <button
                      key={option.name}
                      type="button"
                      aria-label={label(option.name)}
                      aria-pressed={icon?.color === projectIconColorName(option.name)}
                      disabled={busy}
                      className={OPTION}
                      onClick={() => void act("color", { value: option.name })}
                    >
                      <span
                        aria-hidden
                        className={cn("size-4 rounded-full")}
                        style={{ background: option.css }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}
          {problem ? (
            <p role="alert" className="text-sm text-destructive-foreground">
              {problem}
            </p>
          ) : null}
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button
          type="button"
          variant="destructive-outline"
          className="sm:mr-auto"
          disabled={busy}
          onClick={() => void remove()}
        >
          <Trash2Icon />
          {gt`Remove`}
        </Button>
        <Button type="button" variant="outline" onClick={closeProjectDialog}>
          {gt`Cancel`}
        </Button>
        <Button type="submit" disabled={busy || !name.trim()}>
          {gt`Save`}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ProjectDialogHost() {
  const projectId = useProjectDialog((state) => state.projectId);
  return (
    <Dialog open={projectId !== null} onOpenChange={(open) => !open && closeProjectDialog()}>
      <DialogPopup className="sm:max-w-md">
        {projectId ? <ProjectForm key={projectId} projectId={projectId} /> : null}
      </DialogPopup>
    </Dialog>
  );
}
