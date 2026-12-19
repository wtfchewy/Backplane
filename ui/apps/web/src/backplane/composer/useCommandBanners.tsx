import { useGT } from "gt-react";
import { KeyRoundIcon, MessageCircleQuestionIcon } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

import ChatMarkdown from "~/components/ChatMarkdown";
import type { ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import { Spinner } from "~/components/ui/spinner";
import {
  closeAnswer,
  closeSecret,
  commandCards,
  takeAnswer,
  watchCommandCards,
} from "@t3tools/backplane/composerRun";
import { liveHub } from "@t3tools/backplane/connection";
import type { SecretAsks } from "@t3tools/backplane/threadPanels";
import { showRefusal } from "../threads/failed";
import { useThreadPanel } from "../threads/useThreadPanel";
import { useLiveHub } from "../viewers/useHardwareViews";
import { SecretForm } from "./SecretForm";

/** Over the composer: a side question's answer, and the secrets an agent or a person asked for. */
export function useCommandBanners(thread: string | null): ReadonlyArray<ComposerBannerStackItem> {
  const gt = useGT();
  const hub = useLiveHub();
  const cards = useSyncExternalStore(watchCommandCards, commandCards);
  const answer = thread === null ? undefined : cards.answers[thread];
  const opened = thread === null ? undefined : cards.secrets[thread];
  const asked = useThreadPanel<SecretAsks>("secret.asks", hub?.pairedBrowser ? null : thread);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- an answer to a side question comes as a push
  useEffect(
    () =>
      hub?.onPush((push) => {
        if (push.k === "btw") takeAnswer(push);
      }),
    [hub],
  );
  if (thread === null) return [];

  const secretBanner = (
    key: string,
    name: string,
    purpose: string,
    close: () => void,
    saved: () => void,
  ): ComposerBannerStackItem => ({
    id: `secret:${key}`,
    variant: "default",
    icon: <KeyRoundIcon />,
    title: name ? gt`Secret ${{ name }}` : gt`New secret`,
    ...(purpose ? { description: purpose } : {}),
    children: <SecretForm thread={thread} name={name} purpose={purpose} onSaved={saved} />,
    dismissLabel: gt`Dismiss`,
    onDismiss: close,
  });

  const items: Array<ComposerBannerStackItem> = [];
  if (answer) {
    items.push({
      id: "side-answer",
      variant: "default",
      icon: <MessageCircleQuestionIcon />,
      title: answer.q,
      children:
        answer.a === null ? (
          <span className="flex items-center gap-2 pt-1 text-secondary-label text-xs">
            <Spinner className="size-3" />
            {gt`Answering`}
          </span>
        ) : (
          <div className="max-h-64 overflow-y-auto pt-1 text-sm">
            <ChatMarkdown text={answer.a} cwd={undefined} />
          </div>
        ),
      dismissLabel: gt`Close`,
      onDismiss: () => closeAnswer(thread),
    });
  }
  for (const { name, purpose } of asked.value?.asks ?? []) {
    const dismiss = () =>
      void liveHub()
        ?.call("secret.dismiss", { name })
        .then(asked.refresh, showRefusal(gt`The request was not dismissed`));
    items.push(secretBanner(name, name, purpose, dismiss, asked.refresh));
  }
  if (opened !== undefined && !asked.value?.asks.some(({ name }) => name === opened)) {
    const close = () => closeSecret(thread);
    items.push(secretBanner("opened", opened, "", close, close));
  }
  return items;
}
