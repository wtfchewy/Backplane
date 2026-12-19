/** Starting a swarm, and adding a member to one. */
import { type EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { toastManager } from "~/components/ui/toast";
import type { ProviderInstanceEntry } from "~/providerInstances";
import { useProjects } from "~/state/entities";
import { usePrimaryEnvironmentId } from "~/state/environments";
import type { HubConnection } from "@t3tools/backplane/hub";
import { useLiveHub } from "../viewers/useHardwareViews";
import { AgentPicker, firstChoice, useReadyAgents } from "./AgentPicker";
import { CHATS_PROJECT_ID, roomThreadId } from "@t3tools/backplane/crew";
import { CrewDialog } from "./CrewDialogs";
import {
  actOnSwarm,
  createSwarm,
  MAX_MEMBERS,
  memberOf,
  MIN_MEMBERS,
  type AgentChoice,
} from "@t3tools/backplane/swarm";
import { closeSwarmDialog, useSwarmDialog } from "./swarmDialogStore";

export function SwarmDialogHost() {
  const { open } = useSwarmDialog();
  const hub = useLiveHub();
  const environmentId = usePrimaryEnvironmentId();
  const agents = useReadyAgents(environmentId);
  if (!open || !hub || !environmentId) return null;
  const common = { hub, environmentId, agents };
  return open.kind === "new" ? (
    <NewSwarm {...common} project={open.project} />
  ) : (
    <AddMember {...common} room={open.room} />
  );
}

interface DialogProps {
  readonly hub: HubConnection;
  readonly environmentId: EnvironmentId;
  readonly agents: ReadonlyArray<ProviderInstanceEntry>;
}

interface Row {
  readonly key: number;
  /** Null until one is picked: the first agent that can start. */
  readonly choice: AgentChoice | null;
  readonly role: string;
}

function MemberFields(props: {
  readonly dialog: DialogProps;
  readonly row: Row;
  readonly onChange: (row: Row) => void;
  readonly onRemove?: (() => void) | undefined;
}) {
  const gt = useGT();
  const { dialog, row } = props;
  const choice = row.choice ?? (dialog.agents[0] ? firstChoice(dialog.agents[0]) : null);
  if (!choice) return null;
  return (
    <div className="flex items-center gap-2">
      <AgentPicker
        environmentId={dialog.environmentId}
        agents={dialog.agents}
        choice={choice}
        onChange={(next) => props.onChange({ ...row, choice: next })}
      />
      <Input
        className="min-w-0 flex-1"
        aria-label={gt`Role`}
        placeholder={gt`Role (optional)`}
        maxLength={40}
        value={row.role}
        onChange={(event) => props.onChange({ ...row, role: event.target.value })}
      />
      {props.onRemove ? (
        <Button
          type="button"
          size="icon-sm"
          variant="ghost-muted"
          aria-label={gt`Remove this member`}
          onClick={props.onRemove}
        >
          <XIcon />
        </Button>
      ) : null}
    </div>
  );
}

const memberFrom = (row: Row, agents: ReadonlyArray<ProviderInstanceEntry>) =>
  memberOf(row.choice ?? firstChoice(agents[0]!), row.role);

const NoAgents = () => (
  <p className="text-muted-foreground text-sm">
    <T>No agent is ready. Sign in to one in Settings › Accounts.</T>
  </p>
);

function NewSwarm(props: DialogProps & { readonly project: string | null }) {
  const gt = useGT();
  const navigate = useNavigate();
  const projects = useProjects().filter((project) => project.id !== CHATS_PROJECT_ID);
  const [picked, setPicked] = useState<string | null>(props.project);
  const [topic, setTopic] = useState("");
  const [goal, setGoal] = useState("");
  const [seed, setSeed] = useState("");
  const [rows, setRows] = useState<ReadonlyArray<Row>>([
    { key: 0, choice: null, role: "" },
    { key: 1, choice: null, role: "" },
  ]);
  const project = projects.find(({ id }) => id === picked) ?? (picked ? undefined : projects[0]);
  const start = async () => {
    if (!project) return;
    const { room, failed } = await createSwarm(props.hub, {
      project: project.id,
      topic: topic.trim(),
      members: rows.map((row) => memberFrom(row, props.agents)),
      ...(goal.trim() ? { goal: goal.trim() } : {}),
      ...(seed.trim() ? { seed: seed.trim() } : {}),
    });
    if (failed.length > 0) {
      toastManager.add({
        type: "warning",
        title: gt`Not every member started`,
        description: failed.join("\n"),
      });
    }
    await navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: props.environmentId, threadId: ThreadId.make(roomThreadId(room)) },
    });
  };
  return (
    <CrewDialog
      title={gt`New swarm`}
      description={gt`Several agents work on one goal and talk on one board. Nobody leads.`}
      submitLabel={gt`Start`}
      canSubmit={project !== undefined && topic.trim().length > 0 && props.agents.length > 0}
      submit={start}
      onClose={closeSwarmDialog}
    >
      {props.project === null ? (
        <Label className="flex flex-col items-start gap-2">
          {gt`Project`}
          <Select value={project?.id ?? null} onValueChange={(next) => setPicked(next)}>
            <SelectTrigger>
              <SelectValue>{project?.title ?? gt`Choose a project`}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {projects.map(({ id, title }) => (
                <SelectItem key={id} value={id}>
                  {title}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Label>
      ) : null}
      <Label className="flex flex-col items-start gap-2">
        {gt`Topic`}
        <Input
          autoFocus
          value={topic}
          maxLength={60}
          onChange={(event) => setTopic(event.target.value)}
        />
      </Label>
      <Label className="flex flex-col items-start gap-2">
        {gt`Goal (optional)`}
        <Input value={goal} onChange={(event) => setGoal(event.target.value)} />
      </Label>
      <Label className="flex flex-col items-start gap-2">
        {gt`First message (optional)`}
        <Textarea value={seed} onChange={(event) => setSeed(event.target.value)} />
      </Label>
      <div className="flex flex-col gap-2" role="group" aria-label={gt`Members`}>
        <span className="font-medium text-sm">{gt`Members`}</span>
        {props.agents.length === 0 ? <NoAgents /> : null}
        {props.agents.length === 0
          ? null
          : rows.map((row) => (
              <MemberFields
                key={row.key}
                dialog={props}
                row={row}
                onChange={(next) =>
                  setRows(rows.map((held) => (held.key === next.key ? next : held)))
                }
                onRemove={
                  rows.length > MIN_MEMBERS
                    ? () => setRows(rows.filter((held) => held.key !== row.key))
                    : undefined
                }
              />
            ))}
        {props.agents.length > 0 && rows.length < MAX_MEMBERS ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="self-start"
            onClick={() =>
              setRows([
                ...rows,
                { key: rows.at(-1)!.key + 1, choice: rows.at(-1)!.choice, role: "" },
              ])
            }
          >
            <PlusIcon />
            {gt`Add a member`}
          </Button>
        ) : null}
      </div>
    </CrewDialog>
  );
}

function AddMember(props: DialogProps & { readonly room: string }) {
  const gt = useGT();
  const [row, setRow] = useState<Row>({ key: 0, choice: null, role: "" });
  return (
    <CrewDialog
      title={gt`Add a member`}
      description={gt`It reads the board and joins in.`}
      submitLabel={gt`Add`}
      canSubmit={props.agents.length > 0}
      submit={() =>
        actOnSwarm(props.hub, props.room, "add", { member: memberFrom(row, props.agents) })
      }
      onClose={closeSwarmDialog}
    >
      {props.agents.length === 0 ? (
        <NoAgents />
      ) : (
        <MemberFields dialog={props} row={row} onChange={setRow} />
      )}
    </CrewDialog>
  );
}
