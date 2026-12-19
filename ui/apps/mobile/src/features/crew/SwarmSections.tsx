/** A swarm's goal and controls, who is in it, and the files they are changing. */
import { useNavigation } from "@react-navigation/native";
import { liveHub } from "@t3tools/backplane/connection";
import { actOnSwarm, hasEnded, MAX_MEMBERS, type SwarmMember } from "@t3tools/backplane/swarm";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { IconButton } from "../../components/ui/IconButton";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { ListSection } from "../../components/ui/ListSection";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { RowPressable } from "../../components/ui/RowPressable";
import { cn } from "../../lib/cn";
import { showRefusal } from "../threads/hub/refused";
import { useSwarmBoard } from "./useSwarmBoard";

const DOT: Readonly<Record<string, string>> = {
  working: "bg-adaptive-sky-600-400",
  waiting: "bg-adaptive-amber-700-400",
  failed: "bg-adaptive-rose-600-400",
};

export function SwarmSections(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
  readonly openThread: (thread: string) => void;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const { board, read } = useSwarmBoard(props.environmentId, props.thread);
  const [busy, setBusy] = useState(false);
  if (!board) return null;
  const { room, members, claims } = board;
  const ended = hasEnded(room);
  const states = {
    active: gt({ context: "state of a swarm" })`Running`,
    paused: gt({ context: "state of a swarm" })`Paused`,
    stopped: gt({ context: "state of a swarm" })`Stopped`,
    done: gt({ context: "state of a swarm" })`Done`,
  };
  const act = (action: string, thread?: string) => {
    const hub = liveHub(props.environmentId);
    if (!hub) return;
    setBusy(true);
    void actOnSwarm(hub, room.id, action, thread === undefined ? {} : { thread })
      .then(read, showRefusal(gt`Could not do this`))
      .finally(() => setBusy(false));
  };
  const stop = () =>
    void Dialog.confirm({
      title: gt`Stop "${{ name: room.name }}"?`,
      message: gt`It cannot be started again. Its board stays.`,
      confirmText: gt({ context: "verb, ends a swarm" })`Stop`,
      destructive: true,
      onConfirm: () => act("stop"),
    });
  const remove = (member: SwarmMember) =>
    void Dialog.confirm({
      title: gt`Remove ${{ name: member.name }}?`,
      message: gt`Its thread stays. The files it claimed are free again.`,
      confirmText: gt({ context: "verb, confirm button" })`Remove`,
      destructive: true,
      onConfirm: () => act("remove", member.thread),
    });
  const nameOf = (thread: string) => members.find((member) => member.thread === thread)?.name ?? "";
  const here = members.filter((member) => member.state !== "removed");
  const paused = room.state === "paused";
  return (
    <>
      <ListSection title={gt`Swarm`}>
        <View className="gap-3 px-4 py-3">
          <Text className="font-t3-medium text-base text-foreground">{states[room.state]}</Text>
          {room.goal ? (
            <Text textRole="footnote" className="text-foreground-muted">
              {room.goal}
            </Text>
          ) : null}
          {ended ? null : (
            <View className="flex-row gap-2">
              <Button
                label={
                  paused
                    ? gt({ context: "verb, continues a swarm" })`Resume`
                    : gt({ context: "verb, holds a swarm" })`Pause`
                }
                icon={paused ? "play" : "pause"}
                size="compact"
                disabled={busy}
                onPress={() => act(paused ? "resume" : "pause")}
              />
              <Button
                label={gt({ context: "verb, ends a swarm" })`Stop`}
                icon="stop"
                size="compact"
                disabled={busy}
                onPress={stop}
              />
            </View>
          )}
        </View>
      </ListSection>
      <ListSection title={gt`Members`}>
        {here.map((member) => (
          <MemberRow
            key={member.member}
            member={member}
            open={() => props.openThread(member.thread)}
            remove={ended ? null : () => remove(member)}
            busy={busy}
          />
        ))}
        {ended || here.length >= MAX_MEMBERS ? null : (
          <ListActionRow
            icon="plus"
            label={gt`Add a member`}
            onPress={() =>
              navigation.navigate("AddSwarmMember", {
                environmentId: props.environmentId,
                room: room.id,
              })
            }
          />
        )}
      </ListSection>
      {claims.length > 0 ? (
        <ListSection title={gt`Files being changed`}>
          {claims.flatMap((claim) =>
            claim.files.map((file) => (
              <View key={`${claim.post}\n${file}`} className="gap-0.5 px-4 py-2.5">
                <Text
                  className="font-mono text-sm text-foreground"
                  numberOfLines={1}
                  ellipsizeMode="middle"
                >
                  {file}
                </Text>
                <Text textRole="footnote" className="text-foreground-muted">
                  {claim.state === "waiting"
                    ? gt`${{ name: nameOf(claim.thread) }} is waiting`
                    : nameOf(claim.thread)}
                </Text>
              </View>
            )),
          )}
        </ListSection>
      ) : null}
    </>
  );
}

function MemberRow(props: {
  readonly member: SwarmMember;
  readonly open: () => void;
  readonly remove: (() => void) | null;
  readonly busy: boolean;
}) {
  const gt = useGT();
  const { member } = props;
  const role = member.role && member.role !== member.name ? member.role : null;
  return (
    <View className="flex-row items-center bg-grouped-card pe-1">
      <RowPressable
        accessibilityRole="button"
        accessibilityLabel={member.name}
        disabled={member.thread === ""}
        onPress={props.open}
        className="min-w-0 flex-1 bg-grouped-card"
      >
        <ListRowLayout
          label={member.name}
          description={[role, member.model || member.provider].filter(Boolean).join(" · ")}
          leading={
            <View
              className={cn("size-2 rounded-full", DOT[member.state] ?? "bg-foreground-muted")}
            />
          }
        />
      </RowPressable>
      {props.remove ? (
        <IconButton
          icon="xmark"
          accessibilityLabel={gt`Remove ${{ name: member.name }}`}
          tintColorClassName="accent-icon-muted"
          disabled={props.busy}
          onPress={props.remove}
        />
      ) : null}
    </View>
  );
}
