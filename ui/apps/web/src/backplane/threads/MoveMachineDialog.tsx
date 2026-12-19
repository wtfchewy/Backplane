/** Moves a thread, its conversation and its git state to another of the person's machines. */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Radio, RadioGroup } from "~/components/ui/radio-group";
import { toastManager } from "~/components/ui/toast";
import { liveHub } from "@t3tools/backplane/connection";
import { reason } from "@t3tools/backplane/rpc";
import { readMachines, targetsOf, type MachineChip } from "./machines";
import { closeThreadDialog } from "./threadDialogStore";

/** The other machine fetches the branch and unpacks the conversation before it answers. */
const MOVE_TIMEOUT_MS = 180_000;

interface MoveReply {
  readonly state?: string;
  readonly thread?: string;
  readonly machine?: string;
  readonly note?: string;
}

export function MoveMachine({ thread }: { readonly thread: ScopedThreadRef }) {
  const gt = useGT();
  const navigate = useNavigate();
  const [targets, setTargets] = useState<ReadonlyArray<MachineChip>>([]);
  const [picked, setPicked] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const to = targets.find(({ value }) => value === picked) ?? targets[0];
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub which machines are linked when the dialog opens
  useEffect(() => {
    let shown = true;
    void readMachines().then(
      (machines) => shown && setTargets(targetsOf(thread.threadId, machines)),
      (error: unknown) => shown && setProblem(reason(error)),
    );
    return () => {
      shown = false;
    };
  }, [thread.threadId]);
  const move = async () => {
    const hub = liveHub();
    if (!hub || !to || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const reply = await hub.call<MoveReply>(
        "thread.move_machine",
        { thread: thread.threadId, to: to.value, note: note.trim(), queue_if_away: true },
        MOVE_TIMEOUT_MS,
      );
      closeThreadDialog();
      toastManager.add({
        type: "success",
        title:
          reply.state === "queued"
            ? gt`This thread moves when ${{ machine: to.label }} is back`
            : gt`Moved to ${{ machine: to.label }}`,
      });
      if (reply.state === "moved" && reply.thread) {
        await navigate({
          to: "/$environmentId/$threadId",
          params: { environmentId: thread.environmentId, threadId: reply.thread },
        });
      }
    } catch (error) {
      setProblem(reason(error));
      setBusy(false);
    }
  };
  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void move();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          <T>Continue on another machine</T>
        </DialogTitle>
        <DialogDescription>
          <T>The conversation and the thread’s git state move with it.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-5">
          <RadioGroup
            aria-label={gt`Machine`}
            value={to?.value ?? ""}
            onValueChange={(value) => setPicked(String(value))}
          >
            {targets.map((machine) => (
              <Label key={machine.value} className="flex items-center gap-2">
                <Radio value={machine.value} />
                {machine.label}
                {machine.away ? (
                  <span className="font-normal text-muted-foreground text-xs">
                    <T>Off now, moves when it is back</T>
                  </span>
                ) : null}
              </Label>
            ))}
          </RadioGroup>
          <Label className="flex flex-col items-start gap-2">
            <T>Note for the agent there</T>
            <Input
              value={note}
              placeholder={gt`Optional`}
              onChange={(event) => setNote(event.target.value)}
            />
          </Label>
          {problem ? (
            <p role="alert" className="text-destructive-foreground text-sm">
              {problem}
            </p>
          ) : null}
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={closeThreadDialog}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" disabled={busy || !to}>
          {busy ? <T>Moving…</T> : <T>Move</T>}
        </Button>
      </DialogFooter>
    </form>
  );
}
