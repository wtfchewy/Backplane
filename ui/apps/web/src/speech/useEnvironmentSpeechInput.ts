import { voiceInputBlocksSubmission } from "@t3tools/client-runtime/voice-input";
import { useEffect, useLayoutEffect, useRef } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";

import { useLiveHub } from "../backplane/viewers/useHardwareViews";
import {
  IDLE_VOICE_STATE,
  presentVoiceOwner,
  useRetainedVoiceInputSession,
  useVoiceInputSessionActivity,
  useVoiceInputSessionSnapshot,
  type VoiceInputSessionActivity,
  type VoiceInputTarget,
} from "./voiceInputSession";

type DraftInput = {
  readonly text: string;
  readonly selection: { readonly start: number; readonly end: number };
};

export type VoiceInputPersistentDraft = {
  readonly readStoredText: () => string | null;
  readonly commitStoredText: (text: string) => void;
  readonly open: () => void;
};

type HookInput = {
  readonly ownerKey: string;
  readonly disabled?: boolean | undefined;
  readonly allowDraftEdits?: boolean;
  /** True for editors that draw the microphone level from this hook; each level re-renders them. */
  readonly readsLevel?: boolean | undefined;
  readonly waitForDraft?: VoiceInputTarget["waitForDraft"];
  readonly waitForSubmission?: VoiceInputTarget["waitForSubmission"];
  readonly readDraft: () => DraftInput;
  readonly commitDraft: (
    text: string,
    selection: { readonly start: number; readonly end: number },
  ) => void;
  /** Names the draft in the indicator shown while a recording's editor is off screen. */
  readonly label?: string | null | undefined;
  /** False while the editor stays mounted out of sight, so the indicator still shows. */
  readonly presented?: boolean | undefined;
  /**
   * A draft that is stored outside its editor keeps recording when the editor shows another
   * owner or unmounts; the transcript lands in the stored draft instead.
   */
  readonly persistentDraft?: VoiceInputPersistentDraft | undefined;
};

/** The session of the hub on this page, when that hub can hear. */
export function useHubVoiceSession() {
  const hub = useLiveHub();
  return useRetainedVoiceInputSession(hub?.has("voice") ? hub : undefined);
}

const selectLevel = (activity: VoiceInputSessionActivity) => activity.level;

export function useEnvironmentSpeechInput(input: HookInput) {
  const session = useHubVoiceSession();
  const snapshot = useVoiceInputSessionSnapshot(session);
  const owns = snapshot.target?.ownerKey === input.ownerKey;
  const level = useVoiceInputSessionActivity(
    input.readsLevel ? session : null,
    input.ownerKey,
    selectLevel,
  );
  const held = owns ? snapshot.state : IDLE_VOICE_STATE;
  // What the hub refuses is put right in its Voice settings, not by recording again.
  const state =
    held.errorCode === "unavailable" ? { ...held, errorAction: "settings" as const } : held;
  // One microphone: another draft's recording leaves this editor without voice input until it ends.
  const busyElsewhere = !owns && voiceInputBlocksSubmission(snapshot.state);

  const latestRef = useRef({ input, session });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes committed props before an async completion can read them through the session
  useLayoutEffect(() => {
    latestRef.current = { input, session };
  });
  const mountedRef = useRef(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a recording outlives its editor and must know when that editor has gone
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- release a recording that cannot outlive its editor
  useEffect(() => () => session?.ownerChanged(latestRef.current.input.ownerKey), [session]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the global indicator this draft is on screen
  useEffect(
    () => (input.presented === false ? undefined : presentVoiceOwner(input.ownerKey)),
    [input.ownerKey, input.presented],
  );

  const createTarget = useStableCallback((): VoiceInputTarget => {
    const { input: started } = latestRef.current;
    const owner = started.ownerKey;
    const persistent = started.persistentDraft ?? null;
    // While this editor shows the owner, the live editor is the draft; otherwise the stored one.
    const live = () => mountedRef.current && latestRef.current.input.ownerKey === owner;
    return {
      ownerKey: owner,
      label: started.label ?? null,
      persistent: persistent !== null,
      open: persistent?.open ?? null,
      waitForSubmission: started.waitForSubmission,
      waitForDraft: (signal) =>
        live() ? latestRef.current.input.waitForDraft?.(signal) : undefined,
      readDraft: () => {
        if (live()) return latestRef.current.input.readDraft();
        const text = persistent?.readStoredText();
        return text == null ? null : { text, selection: { start: text.length, end: text.length } };
      },
      commitDraft: (text, selection) => {
        if (!live()) {
          persistent?.commitStoredText(text);
          return;
        }
        if (latestRef.current.input.disabled) return;
        latestRef.current.input.commitDraft(text, selection);
      },
    };
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a remounted editor takes over its draft's running recording so a queued Send still sees the transcript
  useEffect(() => {
    if (session?.ownerKey === input.ownerKey && voiceInputBlocksSubmission(session.state))
      session.adopt(createTarget());
  }, [session, input.ownerKey, createTarget]);

  const start = useStableCallback(async () => {
    if (!session || latestRef.current.input.disabled || voiceInputBlocksSubmission(session.state))
      return;
    await session.start(createTarget());
  });

  return {
    available:
      session !== null &&
      !busyElsewhere &&
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof AudioWorkletNode !== "undefined",
    state,
    level,
    recordingStartedAt: owns ? snapshot.recordingStartedAt : null,
    draftHadText: owns && snapshot.draftHadText,
    preparing: state.phase === "preparing",
    busyElsewhere,
    blocksSubmission: voiceInputBlocksSubmission(state),
    freezesEditor:
      voiceInputBlocksSubmission(state) && (!input.allowDraftEdits || snapshot.sendPending),
    start,
    submitAfterDictation: useStableCallback((submit: (text: string) => void) => {
      const { input: current } = latestRef.current;
      if (current.disabled || state.phase === "preparing") return;
      if (!session || !voiceInputBlocksSubmission(state)) submit(current.readDraft().text);
      else session.queueSubmission(current.ownerKey, submit);
    }),
    stop: useStableCallback(() => (owns && session ? session.stop() : Promise.resolve())),
    /** Controls this draft's recording later, even once the editor shows another draft. */
    bindRecording: useStableCallback(() => {
      const owner = latestRef.current.input.ownerKey;
      const bound = () => {
        const current = latestRef.current.session;
        return current?.ownerKey === owner ? current : null;
      };
      return {
        stop: () => bound()?.stop() ?? Promise.resolve(),
        cancel: () => bound()?.cancel(),
      };
    }),
    cancel: useStableCallback(() => {
      if (owns) session?.cancel();
    }),
  };
}
