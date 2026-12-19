/** Report a problem or suggest a change: a GitHub draft the person submits, or a thread that does it. */
import { useNavigate } from "@tanstack/react-router";
import { ThreadId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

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
import { Label } from "~/components/ui/label";
import { Radio, RadioGroup } from "~/components/ui/radio-group";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { toastManager } from "~/components/ui/toast";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { usePrimaryEnvironmentId } from "~/state/environments";
import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { useLiveHub } from "../viewers/useHardwareViews";
import {
  askAgent,
  closeReportDialog,
  linkFor,
  NEW_ISSUE_URL,
  reportProjects,
  useReportDialog,
  writeReport,
  type ReportProjects,
} from "./report";

type Way = "github" | "agent";

const NO_PROJECTS: ReportProjects = { project: "", projects: [] };

function Report({ hub }: { readonly hub: HubConnection }) {
  const gt = useGT();
  const navigate = useNavigate();
  const environmentId = usePrimaryEnvironmentId();
  const [way, setWay] = useState<Way>("github");
  const [text, setText] = useState("");
  const [details, setDetails] = useState("");
  const [diagnostics, setDiagnostics] = useState(false);
  const [known, setKnown] = useState(NO_PROJECTS);
  const [picked, setPicked] = useState<string | null>(null);
  /** The whole report, for the person to read and change before it goes anywhere. */
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub which projects there are when the dialog opens
  useEffect(() => {
    let shown = true;
    void reportProjects(hub).then(
      (found) => shown && setKnown(found),
      (error: unknown) => shown && setProblem(reason(error)),
    );
    return () => {
      shown = false;
    };
  }, [hub]);

  const project =
    known.projects.find(({ id }) => id === (picked ?? known.project)) ?? known.projects[0];
  const projectLabel = (row: ReportProjects["projects"][number]) =>
    row.short ? gt`${{ project: row.title }} on ${{ machine: row.short }}` : row.title;

  const send = async () => {
    const input = { text, details, diagnostics };
    if (way === "agent") {
      if (!project || environmentId === null) return;
      const thread = await askAgent(hub, project, input);
      closeReportDialog();
      await navigate({
        to: "/$environmentId/$threadId",
        params: { environmentId, threadId: ThreadId.make(thread) },
      });
      return;
    }
    if (draft === null) {
      setDraft((await writeReport(hub, input)).body);
      setBusy(false);
      return;
    }
    const { url } = await linkFor(hub, draft);
    if (!url) {
      await writeTextToClipboard(draft);
      toastManager.add({
        type: "info",
        title: gt`Report copied`,
        description: gt`It is too long for a link. Paste it into the GitHub form.`,
      });
    }
    window.open(url || NEW_ISSUE_URL, "_blank", "noopener,noreferrer");
    closeReportDialog();
  };
  const submit = () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    setProblem(null);
    void send().catch((error: unknown) => {
      setProblem(reason(error));
      setBusy(false);
    });
  };

  const reviewing = way === "github" && draft !== null;
  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {reviewing ? <T>Check the report</T> : <T>Report a problem or suggest a change</T>}
        </DialogTitle>
        <DialogDescription>
          {reviewing ? (
            <T>GitHub issues are public. Nothing is sent until you submit it there.</T>
          ) : (
            <T>What happened, or what should be different?</T>
          )}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-5">
          {reviewing ? (
            <Textarea
              autoFocus
              aria-label={gt`Report`}
              className="font-mono text-xs"
              rows={14}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          ) : (
            <>
              <Textarea
                autoFocus
                aria-label={gt`What happened`}
                rows={5}
                value={text}
                placeholder={gt`I opened a board and the copper layers stayed blank.`}
                onChange={(event) => setText(event.target.value)}
              />
              <Label className="flex flex-col items-start gap-2">
                <T>Steps to see it (optional)</T>
                <Textarea
                  rows={2}
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                />
              </Label>
              <RadioGroup
                aria-label={gt`Where it goes`}
                value={way}
                onValueChange={(next) => setWay(next as Way)}
              >
                <Label className="flex items-center gap-2">
                  <Radio value="github" />
                  <T>Open a GitHub issue</T>
                </Label>
                <Label className="flex items-center gap-2">
                  <Radio value="agent" />
                  <T>Ask an agent to do it</T>
                </Label>
              </RadioGroup>
              {way === "agent" ? (
                <Label className="flex flex-col items-start gap-2">
                  <T>Project</T>
                  <Select value={project?.id ?? null} onValueChange={(next) => setPicked(next)}>
                    <SelectTrigger>
                      <SelectValue>
                        {project ? projectLabel(project) : gt`No projects yet`}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      {known.projects.map((row) => (
                        <SelectItem key={row.id} value={row.id}>
                          {projectLabel(row)}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </Label>
              ) : hub.pairedBrowser ? null : (
                <Label className="flex items-center justify-between gap-4">
                  <span className="flex flex-col gap-0.5">
                    <T>Add diagnostics</T>
                    <span className="font-normal text-muted-foreground text-xs">
                      <T>Recent timings and error codes. No names, paths or messages.</T>
                    </span>
                  </span>
                  <Switch checked={diagnostics} onCheckedChange={setDiagnostics} />
                </Label>
              )}
            </>
          )}
          {problem ? (
            <p role="alert" className="text-destructive-foreground text-sm">
              {problem}
            </p>
          ) : null}
        </div>
      </DialogPanel>
      <DialogFooter>
        {reviewing ? (
          <Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(null)}>
            <T>Back</T>
          </Button>
        ) : (
          <Button type="button" variant="outline" disabled={busy} onClick={closeReportDialog}>
            <T>Cancel</T>
          </Button>
        )}
        <Button
          type="submit"
          disabled={busy || !text.trim() || (way === "agent" && project === undefined)}
        >
          {way === "agent" ? (
            <T>Start thread</T>
          ) : reviewing ? (
            <T>Open on GitHub</T>
          ) : (
            <T>Continue</T>
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ReportDialogHost() {
  const open = useReportDialog((dialog) => dialog.open);
  const hub = useLiveHub();
  return (
    <Dialog open={open && hub !== undefined} onOpenChange={(next) => !next && closeReportDialog()}>
      <DialogPopup className="sm:max-w-lg">{hub ? <Report hub={hub} /> : null}</DialogPopup>
    </Dialog>
  );
}
