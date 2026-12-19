/** Beside a swarm's board: its goal, who is in it, what they claimed, and the person's controls. */
import { type EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { PauseIcon, PlayIcon, PlusIcon, SquareIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { readLocalApi } from "~/localApi";
import { liveHub } from "@t3tools/backplane/connection";
import { showRefusal } from "../threads/failed";
import { actOnSwarm, hasEnded, MAX_MEMBERS, type SwarmMember } from "@t3tools/backplane/swarm";
import { openAddMember } from "./swarmDialogStore";
import { useSwarmBoard } from "./useSwarmBoard";

const DOT: Record<string, string> = {
  working: "bg-info",
  waiting: "bg-warning",
  failed: "bg-destructive",
};

export function SwarmSection(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const { board, read } = useSwarmBoard(props.thread);
  const [busy, setBusy] = useState(false);
  if (!board) return null;
  const { room, members, claims } = board;
  const ended = hasEnded(room);
  const states = {
    active: gt`Running`,
    paused: gt`Paused`,
    stopped: gt`Stopped`,
    done: gt`Done`,
  };
  const act = (action: string, thread?: string) => {
    const hub = liveHub();
    if (!hub) return;
    setBusy(true);
    void actOnSwarm(hub, room.id, action, thread === undefined ? {} : { thread })
      .then(read, showRefusal(gt`Could not do this`))
      .finally(() => setBusy(false));
  };
  const confirmed = async (question: string, then: () => void) => {
    if (await readLocalApi()?.dialogs.confirm(question, { variant: "destructive" })) then();
  };
  const stop = () =>
    void confirmed(
      [gt`Stop "${{ name: room.name }}"?`, gt`It cannot be started again. Its board stays.`].join(
        "\n",
      ),
      () => act("stop"),
    );
  const remove = (member: SwarmMember) =>
    void confirmed(
      [
        gt`Remove ${{ name: member.name }}?`,
        gt`Its thread stays. The files it claimed are free again.`,
      ].join("\n"),
      () => act("remove", member.thread),
    );
  const nameOf = (thread: string) => members.find((member) => member.thread === thread)?.name ?? "";
  const here = members.filter((member) => member.state !== "removed");
  return (
    <>
      <ThreadDetailsSection
        headingId="thread-details-swarm-heading"
        title={gt`Swarm`}
        actions={
          <Badge variant="outline" size="sm">
            {states[room.state]}
          </Badge>
        }
      >
        <div className="flex flex-col gap-2 px-2.5">
          {room.goal ? <p className="text-[13px] text-foreground/80">{room.goal}</p> : null}
          {ended ? null : (
            <div className="flex gap-1.5">
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() => act(room.state === "paused" ? "resume" : "pause")}
              >
                {room.state === "paused" ? <PlayIcon /> : <PauseIcon />}
                {room.state === "paused" ? gt`Resume` : gt`Pause`}
              </Button>
              <Button size="xs" variant="outline" disabled={busy} onClick={stop}>
                <SquareIcon />
                {gt`Stop`}
              </Button>
            </div>
          )}
        </div>
      </ThreadDetailsSection>
      <ThreadDetailsSection
        headingId="thread-details-members-heading"
        title={gt`Members`}
        actions={
          ended || here.length >= MAX_MEMBERS ? null : (
            <Button
              size="icon-micro"
              variant="ghost-muted"
              aria-label={gt`Add a member`}
              onClick={() => openAddMember(room.id)}
            >
              <PlusIcon />
            </Button>
          )
        }
      >
        <ul>
          {here.map((member) => (
            <MemberRow
              key={member.member}
              member={member}
              open={() => {
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: {
                    environmentId: props.environmentId,
                    threadId: ThreadId.make(member.thread),
                  },
                });
              }}
              remove={ended ? null : () => remove(member)}
            />
          ))}
        </ul>
      </ThreadDetailsSection>
      {claims.length > 0 ? (
        <ThreadDetailsSection
          headingId="thread-details-claims-heading"
          title={gt`Files being changed`}
        >
          <ul className="flex flex-col gap-1 px-2.5 text-xs">
            {claims.flatMap((claim) =>
              claim.files.map((file) => (
                <li key={`${claim.post}\n${file}`} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-mono" title={file}>
                    {file}
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    {claim.state === "waiting"
                      ? gt`${{ name: nameOf(claim.thread) }} is waiting`
                      : nameOf(claim.thread)}
                  </span>
                </li>
              )),
            )}
          </ul>
        </ThreadDetailsSection>
      ) : null}
    </>
  );
}

function MemberRow(props: {
  readonly member: SwarmMember;
  readonly open: () => void;
  readonly remove: (() => void) | null;
}) {
  const gt = useGT();
  const { member } = props;
  const role = member.role && member.role !== member.name ? member.role : null;
  return (
    <li className="group/member relative rounded-lg hover:bg-black/[0.035] dark:hover:bg-white/[0.08]">
      <button
        type="button"
        disabled={member.thread === ""}
        className="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={props.open}
      >
        <span
          aria-hidden
          className={cn(
            "size-2 shrink-0 rounded-full",
            DOT[member.state] ?? "bg-muted-foreground/40",
          )}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-[13px] text-foreground/80">
            {member.name}
          </span>
          <span className="block truncate text-muted-foreground text-xs">
            {[role, member.model || member.provider].filter(Boolean).join(" · ")}
          </span>
        </span>
      </button>
      {props.remove ? (
        <Button
          size="icon-micro"
          variant="ghost-muted"
          aria-label={gt`Remove ${{ name: member.name }}`}
          className="absolute end-1.5 top-1/2 -translate-y-1/2 opacity-0 focus-visible:opacity-100 group-hover/member:opacity-100"
          onClick={props.remove}
        >
          <XIcon />
        </Button>
      ) : null}
    </li>
  );
}
