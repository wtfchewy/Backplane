/** Over the thread list: what the hubs have to say on their own, and at most one question. */
import { useNavigation } from "@react-navigation/native";
import { updateButton } from "@t3tools/backplane/update";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT, useLocale } from "gt-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { ListSection } from "../../components/ui/ListSection";
import { Progress } from "../../components/ui/Progress";
import { RowPressable } from "../../components/ui/RowPressable";
import { useAppActive } from "../../lib/appState";
import { tryOpenWebLink } from "../../lib/openExternalUrl";
import { openSettings } from "../settings/settings-navigation";
import { showRefusal } from "../threads/hub/refused";
import { askOf, type HubAsk, type HubSaid } from "./said";
import { speakerOf, useHubsSaid } from "./useHubsSaid";
import { fleetWords, presenceWords } from "./words";

interface NamedHub {
  readonly environmentId: EnvironmentId;
  readonly label: string;
}

export function HubNotices(props: {
  readonly hubs: ReadonlyArray<NamedHub>;
  /** Only this hub's notices, when the list shows one hub. */
  readonly selected: EnvironmentId | null;
  readonly visible: boolean;
  readonly className?: string;
}) {
  const said = useHubsSaid(props.hubs.map(({ environmentId }) => environmentId));
  const isSeen = useAppActive() && props.visible;
  const several = props.hubs.length > 1;
  const shown = props.hubs.flatMap((hub) => {
    const its = said.get(hub.environmentId);
    return its && (props.selected === null || props.selected === hub.environmentId)
      ? [{ hub, said: its, ask: askOf(its) }]
      : [];
  });
  const asking = shown.find(({ ask }) => ask !== null);
  const speaking = shown.filter(({ said: its }) => hasLines(its));
  if (!asking?.ask && speaking.length === 0) return null;
  return (
    <View className={props.className}>
      {speaking.map(({ hub, said: its }) => (
        <HubLines key={hub.environmentId} hub={hub} said={its} isNamed={several} />
      ))}
      {asking?.ask ? (
        <ListSection>
          <HubQuestion hub={asking.hub} ask={asking.ask} isNamed={several} isSeen={isSeen} />
        </ListSection>
      ) : null}
    </View>
  );
}

const hasLines = (said: HubSaid): boolean =>
  said.restarting !== null ||
  said.back !== null ||
  said.notice !== null ||
  said.presence?.attention === true ||
  (said.fleet !== null && said.fleet.calm !== true) ||
  updateButton(said.update) !== null;

function HubLines({
  hub: { environmentId, label: name },
  said,
  isNamed,
}: {
  readonly hub: NamedHub;
  readonly said: HubSaid;
  readonly isNamed: boolean;
}) {
  const gt = useGT();
  const locale = useLocale();
  const navigation = useNavigation();
  const [busy, setBusy] = useState(false);
  const speaker = speakerOf(environmentId);
  const openMachines = () =>
    openSettings(navigation, "SettingsHubPage", { environmentId, page: "machines" });
  const { presence, fleet, notice, update } = said;
  const away = presence?.attention ? presenceWords(presence, name, locale, gt) : null;
  const behind = fleet ? fleetWords(fleet, name, locale, gt) : null;
  const button = updateButton(update);
  const press = button?.press;
  const lines: Array<ReactNode> = [];
  if (said.restarting !== null) {
    lines.push(<ListRowLayout key="restarting" icon="arrow.clockwise" label={said.restarting} />);
  }
  if (said.back !== null) {
    lines.push(<ListRowLayout key="back" icon="info.circle" label={said.back} />);
  }
  if (notice) {
    lines.push(
      <LineRow
        key="notice"
        icon={notice.tone === "warn" ? "exclamationmark.triangle" : "info.circle"}
        isWarning={notice.tone === "warn"}
        text={notice.text}
        onPress={() => openSettings(navigation, "SettingsHubStatus", { environmentId })}
      />,
    );
  }
  if (presence && away !== null) {
    const canDismiss = presence.allowed_actions.some(({ id }) => id === "dismiss");
    lines.push(
      <LineRow
        key="presence"
        icon={presence.state === "moving" ? "arrow.left.arrow.right" : "wifi.slash"}
        isWarning={presence.tone === "bad"}
        text={away}
        onPress={openMachines}
        {...(canDismiss
          ? {
              onDismiss: () =>
                void speaker
                  .dismissPresence(presence.revision)
                  .catch(showRefusal(gt`This notice stays`)),
            }
          : {})}
      />,
    );
  }
  if (fleet && behind !== null) {
    lines.push(
      <LineRow
        key="fleet"
        icon="desktopcomputer"
        isWarning={fleet.tone === "attention"}
        text={behind}
        onPress={openMachines}
      />,
    );
  }
  if (button && update) {
    lines.push(
      <ListActionRow
        key="update"
        icon="arrow.down.circle"
        label={press ? gt`Update available` : update.line || gt`Updating…`}
        {...(press && update.line ? { description: update.line } : {})}
        loading={busy || !press}
        onPress={() => {
          if (!press) return;
          setBusy(true);
          void speaker
            .update(press)
            .catch(showRefusal(gt`Backplane was not updated`))
            .finally(() => setBusy(false));
        }}
      />,
    );
  }
  if (lines.length === 0) return null;
  return <ListSection {...(isNamed ? { title: name } : {})}>{lines}</ListSection>;
}

function LineRow(props: {
  readonly icon: AppSymbolName;
  readonly isWarning: boolean;
  readonly text: string;
  readonly onPress: () => void;
  readonly onDismiss?: () => void;
}) {
  return (
    <RowPressable
      accessibilityRole="button"
      accessibilityLabel={props.text}
      onPress={props.onPress}
      className="bg-grouped-card"
    >
      <ListRowLayout
        leading={
          <SymbolView
            name={props.icon}
            size={22}
            tintColorClassName={props.isWarning ? "accent-warning-foreground" : "accent-icon"}
          />
        }
        label={props.text}
        accessory={
          props.onDismiss ? (
            <Dismiss onPress={props.onDismiss} />
          ) : (
            <SymbolView name="chevron.right" size={16} tintColorClassName="accent-chevron" />
          )
        }
      />
    </RowPressable>
  );
}

function Dismiss({ onPress }: { readonly onPress: () => void }) {
  const gt = useGT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gt`Dismiss`}
      hitSlop={12}
      className="min-h-6 min-w-6 items-center justify-center active:opacity-60"
      onPress={onPress}
    >
      <SymbolView name="xmark" size={14} tintColorClassName="accent-icon-muted" />
    </Pressable>
  );
}

interface Answer {
  readonly label: string;
  readonly primary?: boolean;
  readonly run: () => unknown;
}

interface Question {
  readonly title: string;
  readonly text: string;
  readonly answers: ReadonlyArray<Answer>;
  readonly refused: string;
  readonly close?: () => Promise<void>;
}

function HubQuestion(props: {
  readonly hub: NamedHub;
  readonly ask: HubAsk;
  readonly isNamed: boolean;
  readonly isSeen: boolean;
}) {
  const { environmentId } = props.hub;
  const [busy, setBusy] = useState(false);
  const question = useQuestion(environmentId, props.ask);
  const shownUsage = props.isSeen && props.ask.kind === "usage" ? props.ask.notice.token : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the hub its usage notice is on the screen, before which it sends nothing
  useEffect(() => {
    if (shownUsage !== null) speakerOf(environmentId).usageShown(shownUsage);
  }, [environmentId, shownUsage]);
  const run = (action: () => unknown) => {
    setBusy(true);
    void Promise.resolve(action())
      .catch(showRefusal(question.refused))
      .finally(() => setBusy(false));
  };
  const { close } = question;
  const card = props.ask.kind === "import" ? props.ask.card : null;
  return (
    <View className="gap-3 p-4">
      <View className="flex-row items-start gap-3">
        <View className="min-w-0 flex-1 gap-1">
          {props.isNamed ? (
            <AppText textRole="footnote" className="text-foreground-muted">
              {props.hub.label}
            </AppText>
          ) : null}
          <AppText textRole="body" className="font-t3-medium text-foreground">
            {question.title}
          </AppText>
          {question.text ? (
            <AppText textRole="footnote" className="text-foreground-muted">
              {question.text}
            </AppText>
          ) : null}
          {card?.lines.map((line) => (
            <AppText key={line} textRole="footnote" className="text-foreground-muted">
              {line}
            </AppText>
          ))}
        </View>
        {close ? <Dismiss onPress={() => run(close)} /> : null}
      </View>
      {card?.state === "running" && card.pct !== null ? (
        <Progress label={card.title} percent={card.pct} />
      ) : null}
      {question.answers.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {question.answers.map((answer) => (
            <Button
              key={answer.label}
              label={answer.label}
              size="compact"
              tone={answer.primary ? "primary" : "secondary"}
              disabled={busy}
              onPress={() => run(answer.run)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function useQuestion(environmentId: EnvironmentId, ask: HubAsk): Question {
  const gt = useGT();
  const navigation = useNavigation();
  const speaker = speakerOf(environmentId);
  const open = (page: string) =>
    openSettings(navigation, "SettingsHubPage", { environmentId, page });
  const notSaved = gt`Your answer was not saved`;
  switch (ask.kind) {
    case "machine": {
      const said = (name: string) => String(ask.prompt.args.find(({ k }) => k === name)?.v ?? "");
      const answer = (action: "allow_tools" | "not_now") => () =>
        speaker.answerMachine(ask.prompt.target_mid, action);
      return {
        title: gt`Allow ${{ bot: said("bot") }} to run builds and tools on ${{ machine: said("machine") }}?`,
        text: gt`${{ bot: said("bot") }} already lives on ${{ home: said("home") }}. You can change this later in Settings, Machines.`,
        refused: notSaved,
        answers: [
          { label: gt`Allow`, primary: true, run: answer("allow_tools") },
          { label: gt`Not now`, run: answer("not_now") },
        ],
      };
    }
    case "import":
      return {
        title: ask.card.title,
        text: ask.card.body,
        refused: gt`That did not work`,
        answers: ask.card.buttons.map((button) => ({
          label: button.label,
          primary: button.on,
          run: () => speaker.answerImport(button),
        })),
      };
    case "pushes": {
      const close = () => speaker.closePushes(ask.token);
      return {
        title: gt`Commits are no longer pushed automatically`,
        text: gt`Backplane commits design files and leaves pushing to you. You can turn automatic pushes back on in Settings.`,
        refused: notSaved,
        close,
        answers: [
          {
            label: gt`Open settings`,
            run: () => {
              open("general");
              return close();
            },
          },
        ],
      };
    }
    case "usage": {
      const { token, text, off, settings } = ask.notice;
      return {
        title: gt`Anonymous usage data`,
        text,
        refused: gt`Nothing was turned off`,
        close: () => speaker.answerUsage(token, "close"),
        answers: [
          { label: off, run: () => speaker.answerUsage(token, "off") },
          { label: settings, run: () => open("about") },
        ],
      };
    }
    case "star": {
      const { token, text, why, label, url } = ask.offer;
      return {
        title: text,
        text: why,
        refused: notSaved,
        close: () => speaker.answerStar(token, "later"),
        answers: [
          {
            label,
            run: async () => {
              if (await tryOpenWebLink(url)) await speaker.answerStar(token, "open");
            },
          },
          { label: gt`Don't ask again`, run: () => speaker.answerStar(token, "dismiss") },
        ],
      };
    }
  }
}
