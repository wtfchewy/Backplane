/**
 * What the hub has to say on its own, as toasts: it restarts, it runs in safe mode, its one-time
 * notice about usage data, a question about a linked machine, and the GitHub star.
 */
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { StarIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { isElectron } from "~/env";
import { getClientSettings } from "~/hooks/useSettings";
import { useThreadRouteRef } from "~/hooks/useThreadRouteTarget";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { hasDesktopNotifications } from "~/threadNotifications";
import { focusedThreadPopout, useThreadPopoutStore } from "~/threadPopoutStore";
import { liveHubStore } from "@t3tools/backplane/connection";
import type {
  HubConnection,
  HubMachinePrompt,
  HubNote,
  HubStarOffer,
} from "@t3tools/backplane/hub";
import { useHubConnection } from "../settings/useHubSettings";
import { showRefusal } from "../threads/failed";
import { BEAT_MS, LookReporter } from "./presence";

type ToastId = ReturnType<typeof toastManager.add>;

interface TelemetryNotice {
  readonly token: string;
  readonly text: string;
  readonly off: string;
  readonly settings: string;
}

export function HubNotices() {
  useLooks();
  useNotes();
  useRestarts();
  useHubState();
  useTelemetryNotice();
  usePushNotice();
  useMachinePrompt();
  useStarOffer();
  return null;
}

/** Tells the hub what is on screen, so a phone stays quiet while the person is here. */
function useLooks(): void {
  const hub = useHubConnection();
  const thread = useThreadRouteRef()?.threadId ?? "";
  const popouts = useThreadPopoutStore((state) => state.popouts);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reports the window's focus and the person's input to the hub
  useEffect(() => {
    if (!hub) return;
    const reporter = new LookReporter();
    const now = (): [thread: string, focused: boolean, now: number] => {
      const popout = focusedThreadPopout();
      return popout
        ? [popout.threadRef.threadId, true, Date.now()]
        : [thread, isLookedAt(), Date.now()];
    };
    const send = (look: ReturnType<LookReporter["looks"]>) => {
      if (look)
        void hub
          .call("desk.look", { ...look, kind: isElectron ? "desktop" : "web" })
          .catch(() => undefined);
    };
    const look = () => send(reporter.looks(...now()));
    const touch = () => send(reporter.touched(...now()));
    look();
    const beat = setInterval(look, BEAT_MS);
    const stop = new AbortController();
    const listen = { passive: true, capture: true, signal: stop.signal } as const;
    for (const target of [window, ...popouts.map((popout) => popout.window)]) {
      for (const name of ["pointerdown", "keydown", "wheel"])
        target.addEventListener(name, touch, listen);
      for (const name of ["focus", "blur"]) target.addEventListener(name, look, listen);
    }
    document.addEventListener("visibilitychange", look, listen);
    return () => {
      clearInterval(beat);
      stop.abort();
    };
  }, [hub, thread, popouts]);
}

const isLookedAt = () => document.visibilityState === "visible" && document.hasFocus();

const NOTES = new Set(["note", "reminder", "merged"]);

/** What a bot tells the person, a reminder, a merge: the threads' own states say everything else. */
function useNotes(): void {
  const gt = useGT();
  const hub = useHubConnection();
  const environmentId = usePrimaryEnvironmentId();
  const navigate = useNavigate();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to what the hub has for the person
  useEffect(() => {
    if (!hub || environmentId === null) return;
    const show = ({ thread, title, body }: HubNote) => {
      const open = () =>
        void navigate({
          to: "/$environmentId/$threadId",
          params: { environmentId, threadId: thread },
        });
      const here = isLookedAt() || focusedThreadPopout() !== undefined;
      if (
        !here &&
        hasDesktopNotifications(getClientSettings().notificationMode) &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted"
      ) {
        const note = new Notification(title, { body, silent: true });
        note.addEventListener("click", () => {
          note.close();
          window.focus();
          void window.desktopBridge?.revealWindow().catch(() => undefined);
          open();
        });
        return;
      }
      const toast = toastManager.add({
        type: "info",
        title,
        description: body,
        // Nobody was here to read it, so it waits.
        ...(here ? {} : { timeout: 0 }),
        actionProps: {
          children: gt`Open thread`,
          onClick: () => {
            toastManager.close(toast);
            open();
          },
        },
      });
    };
    return hub.onNotice((frame) => {
      if (frame.t === "notify" && NOTES.has(frame.kind) && frame.thread) show(frame);
    });
  }, [hub, gt, navigate, environmentId]);
}

/** A restart on purpose is said in the hub's words until it is back. */
function useRestarts(): void {
  const hub = useHubConnection();
  const toast = useRef<ToastId | null>(null);
  useEffect(() => {
    if (!hub) return;
    if (toast.current !== null) toastManager.close(toast.current);
    toast.current = null;
    void hub.hello.then(
      ({ hubBack }) => {
        if (!hubBack) return;
        const { text } = JSON.parse(hubBack) as { readonly text: string };
        toastManager.add({ type: "info", title: text });
      },
      () => undefined,
    );
    return hub.onNotice((frame) => {
      if (frame.t !== "hub.restarting" || toast.current !== null) return;
      toast.current = toastManager.add({ type: "loading", title: frame.text, timeout: 0 });
    });
  }, [hub]);
}

/** Safe mode, or a part of the hub that did not start. */
function useHubState(): void {
  const hub = useHubConnection();
  useEffect(() => {
    if (!hub) return;
    let toast: ToastId | null = null;
    let stopped = false;
    void hub.hello.then(
      ({ notice }) => {
        if (stopped || !notice?.text) return;
        toast = toastManager.add(
          stackedThreadToast({
            type: notice.tone === "warn" ? "warning" : "info",
            title: notice.text,
            timeout: 0,
          }),
        );
      },
      () => undefined,
    );
    return () => {
      stopped = true;
      if (toast !== null) toastManager.close(toast);
    };
  }, [hub]);
}

/** Said once to an install whose hub used to push commits by itself. Closing it is for good. */
function usePushNotice(): void {
  const gt = useGT();
  const hub = useHubConnection();
  const navigate = useNavigate();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub for its notice on each connection
  useEffect(() => {
    if (!hub) return;
    let toast: ToastId | null = null;
    let stopped = false;
    const ask = async () => {
      if ((await hub.hello).pairedBrowser) return;
      const { notice } = await hub.call<{ readonly notice: { readonly token: string } | null }>(
        "gitpush.notice",
      );
      if (stopped || !notice?.token) return;
      const { token } = notice;
      toast = toastManager.add(
        stackedThreadToast({
          type: "info",
          title: gt`Commits are no longer pushed automatically`,
          description: gt`Backplane commits design files and leaves pushing to you. You can turn automatic pushes back on in Settings.`,
          timeout: 0,
          actionProps: {
            children: gt`Open settings`,
            onClick: () => {
              if (toast !== null) toastManager.close(toast);
              void navigate({ to: "/settings/general" });
            },
          },
          data: {
            fullDescription: true,
            hideCopyButton: true,
            onClose: () => {
              if (stopped) return;
              void hub
                .call("gitpush.notice.act", { token, action: "close" })
                .catch(() => undefined);
            },
          },
        }),
      );
    };
    void ask().catch(() => undefined);
    return () => {
      stopped = true;
      if (toast !== null) toastManager.close(toast);
    };
  }, [hub, gt, navigate]);
}

/** The hub sends no usage data before this was on screen, so `shown` follows the drawing. */
function useTelemetryNotice(): void {
  const gt = useGT();
  const hub = useHubConnection();
  const navigate = useNavigate();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub for its notice on each connection
  useEffect(() => {
    if (!hub) return;
    let toast: ToastId | null = null;
    let stopped = false;
    const ask = async () => {
      if ((await hub.hello).pairedBrowser) return;
      const { notice } = await hub.call<{ readonly notice: TelemetryNotice | null }>(
        "telemetry.notice",
      );
      if (stopped || !notice?.token || !notice.text) return;
      const { token } = notice;
      const act = (action: "shown" | "close" | "off") =>
        hub.call("telemetry.notice.act", { token, action });
      const close = () => {
        if (toast !== null) toastManager.close(toast);
      };
      toast = toastManager.add(
        stackedThreadToast({
          type: "info",
          title: gt`Anonymous usage data`,
          description: notice.text,
          timeout: 0,
          actionProps: {
            children: notice.off,
            onClick: () => void act("off").then(close, showRefusal(gt`Nothing was turned off`)),
          },
          data: {
            fullDescription: true,
            hideCopyButton: true,
            secondaryActionProps: {
              children: notice.settings,
              onClick: () => void navigate({ to: "/settings/about" }),
            },
            onClose: () => {
              if (!stopped) void act("close").catch(() => undefined);
            },
          },
        }),
      );
      requestAnimationFrame(() => {
        if (!stopped && !document.hidden) void act("shown").catch(() => undefined);
      });
    };
    void ask().catch(() => undefined);
    return () => {
      stopped = true;
      if (toast !== null) toastManager.close(toast);
    };
  }, [hub, gt, navigate]);
}

/** Whether the assistant may build and run tools on a machine that was just linked. */
function useMachinePrompt(): void {
  const gt = useGT();
  const hub = useHubConnection();
  const [prompt, setPrompt] = useState<HubMachinePrompt | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the question comes with the connection and changes by a push
  useEffect(() => {
    setPrompt(null);
    if (!hub) return;
    void hub.hello.then(
      ({ secondMachinePrompt }) => setPrompt(secondMachinePrompt ?? null),
      () => undefined,
    );
    return hub.onPush((push) => {
      if (push.k === "secondMachinePrompt")
        setPrompt((push.secondMachinePrompt as HubMachinePrompt | null) ?? null);
    });
  }, [hub]);
  const mid = prompt?.target_mid;
  const said = (name: string) => String(prompt?.args.find(({ k }) => k === name)?.v ?? "");
  const [bot, home, machine] = [said("bot"), said("home"), said("machine")];
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- shows the hub's question as a toast while it is open
  useEffect(() => {
    if (!hub || mid === undefined) return;
    const answer = (action: "allow_tools" | "not_now") =>
      void hub
        .call<{ readonly prompt?: HubMachinePrompt | null }>("prompt.second_machine.act", {
          mid,
          action,
        })
        .then((next) => setPrompt(next.prompt ?? null), showRefusal(gt`Your answer was not saved`));
    const toast = toastManager.add(
      stackedThreadToast({
        type: "info",
        title: gt`Allow ${{ bot }} to run builds and tools on ${{ machine }}?`,
        description: hub.pairedBrowser
          ? gt`${{ bot }} already lives on ${{ home }}. Decide this on your computer or phone.`
          : gt`${{ bot }} already lives on ${{ home }}. You can change this later in Settings, Machines.`,
        timeout: 0,
        ...(hub.pairedBrowser
          ? {}
          : { actionProps: { children: gt`Allow`, onClick: () => answer("allow_tools") } }),
        data: {
          fullDescription: true,
          hideCopyButton: true,
          ...(hub.pairedBrowser
            ? {}
            : {
                secondaryActionProps: {
                  children: gt`Not now`,
                  onClick: () => answer("not_now"),
                },
              }),
        },
      }),
    );
    return () => toastManager.close(toast);
  }, [hub, gt, mid, bot, home, machine]);
}

/** It waits for a quiet moment: nothing running on screen and nothing half written. */
function starIsDue(thread: string): boolean {
  const composer = document.querySelector(
    '[data-workspace-area="composer"] [contenteditable="true"]',
  );
  return (
    !document.hidden &&
    !location.pathname.startsWith("/settings") &&
    liveHubStore()?.threads.get(thread)?.state !== "working" &&
    !composer?.textContent?.trim()
  );
}

const STAR_RETRY_MS = 5_000;

function useStarOffer(): void {
  const gt = useGT();
  const hub = useHubConnection();
  const thread = useThreadRouteRef()?.threadId ?? "";
  const [offer, setOffer] = useState<HubStarOffer | null>(null);
  const token = offer?.token;
  const current = useRef({ offer, thread });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the waiting card reads the thread and offer of the moment it is due
  useEffect(() => {
    current.current = { offer, thread };
  }, [offer, thread]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the offer comes by a call on connecting and by a push
  useEffect(() => {
    if (!hub) return;
    void readStarOffer(hub).then(setOffer, () => undefined);
    return hub.onNotice((frame) => {
      if (frame.t === "star") setOffer(frame.offer);
    });
  }, [hub]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- shows the offer as a toast once the person is not busy
  useEffect(() => {
    if (!hub || token === undefined) return;
    let toast: ToastId | null = null;
    let decided = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const nudge = (action: "open" | "later" | "dismiss") => {
      if (decided) return;
      decided = true;
      setOffer(null);
      void hub.call("star.nudge", { token, action }).catch(() => undefined);
    };
    const show = () => {
      const { offer: star, thread: shown } = current.current;
      if (!star) return;
      if (!starIsDue(shown)) {
        timer = setTimeout(show, STAR_RETRY_MS);
        return;
      }
      toast = toastManager.add(
        stackedThreadToast({
          type: "info",
          title: star.text,
          description: star.why,
          timeout: 0,
          actionProps: {
            children: star.label,
            onClick: () => {
              window.open(star.url, "_blank", "noopener,noreferrer");
              nudge("open");
            },
          },
          data: {
            leadingIcon: <StarIcon />,
            fullDescription: true,
            hideCopyButton: true,
            secondaryActionProps: {
              children: gt`Don't ask again`,
              onClick: () => nudge("dismiss"),
            },
            // Closing it is "later": the hub asks again in a week.
            onClose: () => nudge("later"),
          },
        }),
      );
    };
    show();
    return () => {
      decided = true;
      clearTimeout(timer);
      if (toast !== null) toastManager.close(toast);
    };
  }, [hub, gt, token]);
}

async function readStarOffer(hub: HubConnection): Promise<HubStarOffer | null> {
  if ((await hub.hello).pairedBrowser) return null;
  return (await hub.call<{ readonly offer: HubStarOffer | null }>("star.offer")).offer;
}
