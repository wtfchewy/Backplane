import { useGT } from "gt-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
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
import { Textarea } from "~/components/ui/textarea";
import type { HubConnection } from "@t3tools/backplane/hub";
import { CatAvatar } from "./CatAvatar";
import {
  createBot,
  createRoom,
  currentCrew,
  renameBot,
  type Crew,
  type HubBot,
} from "@t3tools/backplane/crew";

export function CrewDialog(props: {
  readonly title: string;
  readonly description: string;
  readonly submitLabel: string;
  readonly canSubmit: boolean;
  readonly submit: () => Promise<unknown>;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async () => {
    if (busy || !props.canSubmit) return;
    setBusy(true);
    setProblem(null);
    try {
      await props.submit();
      props.onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) props.onClose();
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{props.title}</DialogTitle>
            <DialogDescription>{props.description}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              {props.children}
              {problem ? (
                <p role="alert" className="text-sm text-destructive-foreground">
                  {problem}
                </p>
              ) : null}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={props.onClose}>
              {gt`Cancel`}
            </Button>
            <Button type="submit" disabled={busy || !props.canSubmit}>
              {props.submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

type ThreadOf = (crew: Crew) => string | undefined;

/** The first bot is the uberbot: the one that looks after the others. */
export function NewBotDialog(props: {
  readonly hub: HubConnection;
  readonly first: boolean;
  readonly onCreated: (threadOf: ThreadOf) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [name, setName] = useState(props.first ? "Bub" : "");
  const [persona, setPersona] = useState("");
  return (
    <CrewDialog
      title={gt`New bot`}
      description={
        props.first
          ? gt`Your first bot looks after the others.`
          : gt`A bot keeps its own chat, memory and routines.`
      }
      submitLabel={gt`Create bot`}
      canSubmit={name.trim().length > 0}
      submit={async () => {
        const id = await createBot(props.hub, {
          name: name.trim(),
          persona: persona.trim(),
          uber: props.first,
        });
        props.onCreated((crew) => crew.bots.find((bot) => bot.id === id)?.thread);
      }}
      onClose={props.onClose}
    >
      <Label className="flex flex-col items-start gap-2">
        {gt`Name`}
        <Input
          autoFocus
          value={name}
          maxLength={24}
          onChange={(event) => setName(event.target.value)}
        />
      </Label>
      <Label className="flex flex-col items-start gap-2">
        {gt`What it does`}
        <Textarea
          value={persona}
          placeholder={gt`Reviews layouts for noise and return paths`}
          onChange={(event) => setPersona(event.target.value)}
        />
      </Label>
    </CrewDialog>
  );
}

export function NewRoomDialog(props: {
  readonly hub: HubConnection;
  readonly bots: ReadonlyArray<HubBot>;
  readonly onCreated: (threadOf: ThreadOf) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [name, setName] = useState("");
  const [members, setMembers] = useState<ReadonlyArray<string>>([]);
  return (
    <CrewDialog
      title={gt`New room`}
      description={gt`Everyone in a room sees every message.`}
      submitLabel={gt`Create room`}
      canSubmit={name.trim().length > 0 && members.length > 0}
      submit={async () => {
        props.onCreated(await createRoom(props.hub, name.trim(), members, currentCrew()));
      }}
      onClose={props.onClose}
    >
      <Label className="flex flex-col items-start gap-2">
        {gt`Name`}
        <Input
          autoFocus
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
        />
      </Label>
      <div className="flex flex-col gap-1" role="group" aria-label={gt`Bots`}>
        {props.bots.map((bot) => (
          <Label
            key={bot.id}
            className="flex h-9 cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-accent"
          >
            <Checkbox
              checked={members.includes(bot.id)}
              onCheckedChange={(checked) =>
                setMembers((current) =>
                  checked ? [...current, bot.id] : current.filter((id) => id !== bot.id),
                )
              }
            />
            <CatAvatar look={bot.look} color={bot.color} />
            <span className="min-w-0 truncate">{bot.name}</span>
          </Label>
        ))}
      </div>
    </CrewDialog>
  );
}

export function RenameBotDialog(props: {
  readonly hub: HubConnection;
  readonly bot: HubBot;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [name, setName] = useState(props.bot.name);
  return (
    <CrewDialog
      title={gt`Rename bot`}
      description={gt`Its chat and its rooms show the new name.`}
      submitLabel={gt`Rename`}
      canSubmit={name.trim().length > 0}
      submit={() => renameBot(props.hub, props.bot.id, name.trim())}
      onClose={props.onClose}
    >
      <Label className="flex flex-col items-start gap-2">
        {gt`Name`}
        <Input
          autoFocus
          value={name}
          maxLength={24}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setName(event.target.value)}
        />
      </Label>
    </CrewDialog>
  );
}
