/** Over the composer: what holds the thread, what it waits for, and what a command left there. */
import {
  closeAnswer,
  closeSecret,
  commandCards,
  takeAnswer,
  watchCommandCards,
} from "@t3tools/backplane/composerRun";
import { liveHubStore } from "@t3tools/backplane/connection";
import {
  ONE_ENTRY,
  PAUSE_AREAS,
  pressPause,
  type SecretAsks,
  type ThreadPauses,
  type ThreadReview,
} from "@t3tools/backplane/threadPanels";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ScrollView } from "react-native";

import { AppActivityIndicator } from "../../../components/ui/AppActivityIndicator";
import { AppTextInput } from "../../../components/ui/AppText";
import { useHub } from "../../settings/hub/useHub";
import { ComposerCard } from "./ComposerCard";
import { HubMarkdown } from "./HubMarkdown";
import { showRefusal } from "./refused";
import { SecretForm } from "./SecretForm";
import { useHeld } from "./useHubEntry";
import { useThreadPanel } from "./useThreadPanel";

interface Place {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}

export function HubBanners(props: Place) {
  return (
    <>
      <ReviewBanner {...props} />
      <PauseBanners {...props} />
      <NewsBanner {...props} />
      <SideAnswer {...props} />
      <SecretBanners {...props} />
      <PlanBanner {...props} />
    </>
  );
}

/** A thread that may only read: why, and the way to let it edit. */
function ReviewBanner({ environmentId, thread }: Place) {
  const gt = useGT();
  const { hub, value, refresh } = useThreadPanel<ThreadReview>(
    "thread.review",
    environmentId,
    thread,
  );
  const [busy, setBusy] = useState(false);
  const review = value?.review;
  if (!review) return null;
  const press = () => {
    if (!hub) return;
    setBusy(true);
    void hub
      .call("thread.review", { thread, on: String(review.value) === "true" })
      .then(refresh, showRefusal(gt`Review mode did not change`))
      .finally(() => setBusy(false));
  };
  return (
    <ComposerCard
      icon="eye"
      title={review.text}
      buttons={[{ label: review.button, disabled: busy, onPress: press }]}
    />
  );
}

/** A spending or usage limit that holds the thread: why, and how to go on. */
function PauseBanners({ environmentId, thread }: Place) {
  const gt = useGT();
  const { hub, value, refresh } = useThreadPanel<ThreadPauses>(
    "thread.entries",
    environmentId,
    thread,
    ONE_ENTRY,
  );
  const [busy, setBusy] = useState(false);
  return PAUSE_AREAS.map((area) => {
    const pause = value?.[area];
    return pause ? (
      <ComposerCard
        key={area}
        icon="pause.circle"
        title={pause.head}
        description={pause.text}
        buttons={pause.buttons.map((button) => ({
          label: button.label,
          primary: button.primary === true,
          disabled: busy,
          onPress: () => {
            if (!hub) return;
            setBusy(true);
            void pressPause(hub, thread, area, button)
              .then(refresh, showRefusal(gt`The limit did not change`))
              .finally(() => setBusy(false));
          },
        }))}
      />
    ) : null;
  });
}

/** Once several updates wait to be read. A single one has its own button. */
function NewsBanner({ environmentId, thread }: Place) {
  const gt = useGT();
  const hub = useHub(environmentId);
  const unread = useHeld(
    environmentId,
    () => liveHubStore(environmentId)?.openThread(thread)?.unreadNews() ?? 0,
  );
  if (unread < 2) return null;
  return (
    <ComposerCard
      icon="bell"
      title={gt`${{ count: unread }} unread updates`}
      buttons={[
        {
          label: gt`Mark all read`,
          onPress: () =>
            void hub?.call("push.ack_all", { thread }).catch(showRefusal(gt`Could not mark these`)),
        },
      ]}
    />
  );
}

function SideAnswer({ environmentId, thread }: Place) {
  const gt = useGT();
  const hub = useHub(environmentId);
  const answer = useSyncExternalStore(watchCommandCards, commandCards).answers[thread];
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- an answer to a side question comes as a push
  useEffect(
    () =>
      hub?.onPush((push) => {
        if (push.k === "btw") takeAnswer(push);
      }),
    [hub],
  );
  if (!answer) return null;
  return (
    <ComposerCard icon="questionmark.bubble" title={answer.q} onDismiss={() => closeAnswer(thread)}>
      {answer.a === null ? (
        <AppActivityIndicator size="small" accessibilityLabel={gt`Answering`} />
      ) : (
        <ScrollView className="max-h-64 grow-0" nestedScrollEnabled alwaysBounceVertical={false}>
          <HubMarkdown environmentId={environmentId} thread={thread} text={answer.a} />
        </ScrollView>
      )}
    </ComposerCard>
  );
}

/** The secrets an agent asked for, and the one a person opened with `/secret`. */
function SecretBanners({ environmentId, thread }: Place) {
  const gt = useGT();
  const opened = useSyncExternalStore(watchCommandCards, commandCards).secrets[thread];
  const { hub, value, refresh } = useThreadPanel<SecretAsks>("secret.asks", environmentId, thread);
  if (!hub || hub.pairedBrowser) return null;
  const asks = value?.asks ?? [];
  const card = (
    key: string,
    name: string,
    purpose: string,
    close: () => void,
    saved: () => void,
  ) => (
    <ComposerCard
      key={key}
      icon="key"
      title={name ? gt`Secret ${{ name }}` : gt`New secret`}
      {...(purpose ? { description: purpose } : {})}
      onDismiss={close}
    >
      <SecretForm hub={hub} thread={thread} name={name} purpose={purpose} onSaved={saved} />
    </ComposerCard>
  );
  const closeOpened = () => closeSecret(thread);
  return (
    <>
      {asks.map(({ name, purpose }) =>
        card(
          `asked:${name}`,
          name,
          purpose,
          () =>
            void hub
              .call("secret.dismiss", { name })
              .then(refresh, showRefusal(gt`The request was not dismissed`)),
          refresh,
        ),
      )}
      {opened !== undefined && !asks.some(({ name }) => name === opened)
        ? card("opened", opened, "", closeOpened, closeOpened)
        : null}
    </>
  );
}

/** While a proposed plan waits: build it, change it or drop it. */
function PlanBanner({ environmentId, thread }: Place) {
  const gt = useGT();
  const hub = useHub(environmentId);
  const ask = useHeld(
    environmentId,
    () => liveHubStore(environmentId)?.openThread(thread)?.openPlan() ?? "",
  );
  const [revising, setRevising] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  if (ask === "" || !hub) return null;
  const answer = (word: string) => {
    setBusy(true);
    void hub
      .call("ask.answer", { ask, answer: word })
      .then(
        () => {
          setRevising("");
          setText("");
        },
        showRefusal(gt`The plan was not answered`),
      )
      .finally(() => setBusy(false));
  };
  const changing = revising === ask;
  return (
    <ComposerCard
      icon="checklist"
      title={gt`Proposed plan ready for review`}
      buttons={
        changing
          ? [
              { label: gt`Cancel`, disabled: busy, onPress: () => setRevising("") },
              {
                label: gt`Send`,
                primary: true,
                disabled: busy || text.trim() === "",
                onPress: () => answer(`revise:${text.trim()}`),
              },
            ]
          : [
              { label: gt`Dismiss`, disabled: busy, onPress: () => answer("dismiss") },
              { label: gt`Revise`, disabled: busy, onPress: () => setRevising(ask) },
              {
                label: gt`Implement`,
                primary: true,
                disabled: busy,
                onPress: () => answer("implement"),
              },
            ]
      }
    >
      {changing ? (
        <AppTextInput
          autoFocus
          multiline
          className="max-h-32 min-h-11"
          accessibilityLabel={gt`What to change in the plan`}
          placeholder={gt`What should change?`}
          value={text}
          onChangeText={setText}
        />
      ) : null}
    </ComposerCard>
  );
}
