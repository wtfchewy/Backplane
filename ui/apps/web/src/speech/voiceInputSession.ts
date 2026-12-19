import {
  VoiceInputController,
  resolveVoiceInputState,
  voiceInputBlocksSubmission,
  type VoiceDraftSnapshot,
  type VoiceInputControllerDependencies,
  type VoiceInputFailure,
  type VoiceInputState,
} from "@t3tools/client-runtime/voice-input";
import { useMessages } from "gt-react";
import { useEffect, useSyncExternalStore } from "react";

import type { HubConnection } from "@t3tools/backplane/hub";
import { chooseRecordingMicrophone } from "./browserMicrophones";
import { createHubVoiceInputPlatform } from "./hubVoiceInput";

export const IDLE_VOICE_STATE: VoiceInputState = { phase: "idle", error: null, errorAction: null };

type DraftInput = {
  readonly text: string;
  readonly selection: { readonly start: number; readonly end: number };
};

export type VoiceInputTarget = {
  readonly ownerKey: string;
  /** Names the draft in the indicator shown while its editor is off screen. */
  readonly label: string | null;
  /** A target that can outlive its editor (a thread draft) keeps recording when the owner changes. */
  readonly persistent: boolean;
  readonly open: (() => void) | null;
  readonly waitForDraft?: VoiceInputControllerDependencies["waitForDraft"];
  readonly waitForSubmission?: VoiceInputControllerDependencies["waitForDraft"];
  readonly readDraft: () => DraftInput | null;
  readonly commitDraft: (text: string, selection: DraftInput["selection"]) => void;
};

export type VoiceInputSessionSnapshot = {
  readonly state: VoiceInputState;
  readonly target: VoiceInputTarget | null;
  /** Wall-clock start of the current recording, so every view shows the same elapsed time. */
  readonly recordingStartedAt: number | null;
  /** The draft already held text when this recording began, so its meter must not cover it. */
  readonly draftHadText: boolean;
  readonly sendPending: boolean;
};

export type VoiceInputSessionActivity = {
  readonly level: number;
  /** Counts levels received, so a meter redraws its scrolling history even when the level repeats. */
  readonly levels: number;
};

const SILENT_ACTIVITY: VoiceInputSessionActivity = { level: 0, levels: 0 };
/** More levels than any meter draws at once, newest last. */
const VOICE_LEVEL_HISTORY = 512;
export const SILENT_LEVEL_HISTORY: Float32Array = new Float32Array(VOICE_LEVEL_HISTORY);

/**
 * The browser has one microphone, so every editor shares one dictation per hub connection. The
 * recording belongs to the target that started it, not to whichever editor is mounted now.
 */
export class VoiceInputSession {
  readonly hub: HubConnection;
  private readonly controller: VoiceInputController;
  private target: VoiceInputTarget | null = null;
  private pendingSubmission: {
    readonly ownerKey: string;
    readonly submit: (text: string) => void;
    text?: string;
  } | null = null;
  private snapshot: VoiceInputSessionSnapshot = {
    state: IDLE_VOICE_STATE,
    target: null,
    recordingStartedAt: null,
    draftHadText: false,
    sendPending: false,
  };
  private activity = SILENT_ACTIVITY;
  // Kept here, not in a meter, so a meter that remounts (a thread switch) draws the same recording.
  private readonly levelHistory = new Float32Array(VOICE_LEVEL_HISTORY);
  private readonly listeners = new Set<() => void>();
  private readonly activityListeners = new Set<() => void>();
  private readonly levelListeners = new Set<() => void>();
  private disposed = false;

  constructor(hub: HubConnection) {
    this.hub = hub;
    const platform = createHubVoiceInputPlatform({
      hub,
      getDraft: () => this.target?.ownerKey ?? "",
      getMicrophoneId: chooseRecordingMicrophone,
      onLevel: (level: number) => {
        this.levelHistory.copyWithin(0, 1);
        this.levelHistory[VOICE_LEVEL_HISTORY - 1] = level;
        for (const listener of this.levelListeners) listener();
        this.publishActivity({ level, levels: this.activity.levels + 1 });
      },
      onError: (failure: VoiceInputFailure) => {
        if (!this.disposed) void this.controller.interruptRecording(failure);
      },
    });
    this.controller = new VoiceInputController({
      retryFailedRecording: true,
      recorder: platform.recorder,
      getTranscriber: () => platform.transcriber,
      requestPermission: async () => ({ granted: true, canAskAgain: true }),
      configureRecording: async () => undefined,
      releaseRecording: async () => platform.cancelRecording(),
      deleteRecording: platform.deleteRecording,
      waitForDraft: (signal) => {
        const target = this.target;
        const waiting = this.pendingSubmission && target?.waitForSubmission?.(signal);
        if (!waiting) return target?.waitForDraft?.(signal);
        return waiting.then(() =>
          signal.aborted ? undefined : this.target?.waitForDraft?.(signal),
        );
      },
      readDraft: (): VoiceDraftSnapshot | null => {
        const target = this.target;
        const draft = target?.readDraft();
        return target && draft ? { ownerKey: target.ownerKey, ...draft } : null;
      },
      commitDraft: (text, selection) => {
        const ownerKey = this.target?.ownerKey ?? null;
        this.target?.commitDraft(text, selection);
        if (ownerKey !== null && this.pendingSubmission?.ownerKey === ownerKey) {
          this.pendingSubmission.text = text;
        }
      },
      onStateChange: (state) => {
        if (this.disposed) return;
        const recordingStartedAt =
          state.phase !== "recording" ? null : (this.snapshot.recordingStartedAt ?? Date.now());
        this.publish({
          ...this.snapshot,
          state,
          recordingStartedAt,
          sendPending: voiceInputBlocksSubmission(state) && this.pendingSubmission !== null,
        });
        if (state.phase !== "recording" && state.phase !== "transcribing")
          this.publishActivity(SILENT_ACTIVITY);
        if (state.phase === "error") {
          this.pendingSubmission = null;
          return;
        }
        if (state.phase === "idle" && this.pendingSubmission !== null) {
          const pending = this.pendingSubmission;
          this.pendingSubmission = null;
          if (pending.text !== undefined) pending.submit(pending.text);
        }
      },
    });
  }

  get state(): VoiceInputState {
    return this.controller.currentState;
  }

  get ownerKey(): string | null {
    return this.target?.ownerKey ?? null;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): VoiceInputSessionSnapshot => this.snapshot;

  readonly subscribeActivity = (listener: () => void): (() => void) => {
    this.activityListeners.add(listener);
    return () => this.activityListeners.delete(listener);
  };

  /** Notifies as each level joins the history, so a meter can draw it without a React render. */
  readonly subscribeLevel = (listener: () => void): (() => void) => {
    this.levelListeners.add(listener);
    return () => this.levelListeners.delete(listener);
  };

  readonly getActivity = (): VoiceInputSessionActivity => this.activity;

  /** The recording's levels so far, mutated in place as each one arrives. */
  readonly getLevelHistory = (): Float32Array => this.levelHistory;

  /** Starts recording into `target`, or does nothing while another draft holds the microphone. */
  start(target: VoiceInputTarget): Promise<void> {
    if (this.disposed) return Promise.resolve();
    const busyElsewhere =
      voiceInputBlocksSubmission(this.controller.currentState) &&
      this.target?.ownerKey !== target.ownerKey;
    if (busyElsewhere) return Promise.resolve();
    this.pendingSubmission = null;
    this.target = target;
    this.levelHistory.fill(0);
    for (const listener of this.levelListeners) listener();
    this.publishActivity(SILENT_ACTIVITY);
    const draftHadText = (target.readDraft()?.text.trim().length ?? 0) > 0;
    this.publish({ ...this.snapshot, target, draftHadText });
    return this.controller.start();
  }

  /** A newly mounted editor for the recording's draft replaces the target that started it. */
  adopt(target: VoiceInputTarget): void {
    if (this.disposed || this.target?.ownerKey !== target.ownerKey) return;
    this.target = target;
    this.publish({ ...this.snapshot, target });
  }

  /** Only a successful transcript releases the queued send. */
  queueSubmission(ownerKey: string, submit: (text: string) => void): boolean {
    if (
      this.disposed ||
      this.target?.ownerKey !== ownerKey ||
      !voiceInputBlocksSubmission(this.controller.currentState)
    ) {
      return false;
    }
    this.pendingSubmission = { ownerKey, submit };
    this.publish({ ...this.snapshot, sendPending: true });
    if (this.controller.currentState.phase === "recording") {
      void this.controller.stop();
    }
    return true;
  }

  stop(): Promise<void> {
    return this.controller.stop();
  }

  cancel(): void {
    this.pendingSubmission = null;
    this.controller.cancel();
  }

  /** The editor for `ownerKey` now shows another draft; only a persistent target whose stored draft still exists keeps going. */
  ownerChanged(ownerKey: string): void {
    if (this.target?.ownerKey !== ownerKey) return;
    if (this.target.persistent && this.target.readDraft() !== null) return;
    this.pendingSubmission = null;
    this.controller.ownerChanged();
  }

  dispose(): void {
    this.disposed = true;
    this.pendingSubmission = null;
    this.controller.dispose();
    this.listeners.clear();
    this.activityListeners.clear();
  }

  private publish(snapshot: VoiceInputSessionSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }

  private publishActivity(activity: VoiceInputSessionActivity): void {
    if (activity.level === this.activity.level && activity.levels === this.activity.levels) return;
    this.activity = activity;
    for (const listener of this.activityListeners) listener();
  }
}

const sessions = new Map<VoiceInputSession, number>();
const registryListeners = new Set<() => void>();

export function hasActiveVoiceInput(ownerKey: string): boolean {
  for (const session of sessions.keys()) {
    if (session.ownerKey === ownerKey && voiceInputBlocksSubmission(session.state)) return true;
  }
  return false;
}

export function hasActiveVoiceInputMatching(predicate: (ownerKey: string) => boolean): boolean {
  for (const session of sessions.keys()) {
    if (
      session.ownerKey !== null &&
      voiceInputBlocksSubmission(session.state) &&
      predicate(session.ownerKey)
    ) {
      return true;
    }
  }
  return false;
}

function findSession(hub: HubConnection): VoiceInputSession | null {
  for (const session of sessions.keys()) if (session.hub === hub) return session;
  return null;
}

/** Every holder of a connection shares one session; the last release disposes it. */
function retainVoiceInputSession(hub: HubConnection): () => void {
  const session = findSession(hub) ?? new VoiceInputSession(hub);
  sessions.set(session, (sessions.get(session) ?? 0) + 1);
  for (const listener of registryListeners) listener();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const count = (sessions.get(session) ?? 1) - 1;
    if (count > 0) {
      sessions.set(session, count);
      return;
    }
    sessions.delete(session);
    session.dispose();
    for (const listener of registryListeners) listener();
  };
}

function subscribeRegistry(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}

export function useRetainedVoiceInputSession(
  hub: HubConnection | undefined,
): VoiceInputSession | null {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- retains the shared recording session of this connection while mounted
  useEffect(() => (hub ? retainVoiceInputSession(hub) : undefined), [hub]);
  return useSyncExternalStore(subscribeRegistry, () => (hub ? findSession(hub) : null));
}

const IDLE_SNAPSHOT: VoiceInputSessionSnapshot = {
  state: IDLE_VOICE_STATE,
  target: null,
  recordingStartedAt: null,
  draftHadText: false,
  sendPending: false,
};
const noSubscription = () => () => {};

export function useVoiceInputSessionSnapshot(
  session: VoiceInputSession | null,
): VoiceInputSessionSnapshot {
  const m = useMessages();
  const snapshot = useSyncExternalStore(
    session?.subscribe ?? noSubscription,
    session ? session.getSnapshot : () => IDLE_SNAPSHOT,
  );
  const state = resolveVoiceInputState(snapshot.state, m);
  return state === snapshot.state ? snapshot : { ...snapshot, state };
}

export function useVoiceInputSessionActivity<T>(
  session: VoiceInputSession | null,
  ownerKey: string | null,
  select: (activity: VoiceInputSessionActivity) => T,
): T {
  // Activity changes many times a second, so only the owning editor reads it, and only the part
  // it shows: a reader of the live text does not re-render for each level.
  const owns = useSyncExternalStore(
    session?.subscribe ?? noSubscription,
    () => session !== null && ownerKey !== null && session.ownerKey === ownerKey,
  );
  return useSyncExternalStore(owns && session ? session.subscribeActivity : noSubscription, () =>
    select(owns && session ? session.getActivity() : SILENT_ACTIVITY),
  );
}

// Editors register the owner they show, so the indicator appears only while its draft is off screen.
const presentedOwners = new Map<string, number>();
const presentationListeners = new Set<() => void>();

export function presentVoiceOwner(ownerKey: string): () => void {
  presentedOwners.set(ownerKey, (presentedOwners.get(ownerKey) ?? 0) + 1);
  for (const listener of presentationListeners) listener();
  return () => {
    const count = (presentedOwners.get(ownerKey) ?? 1) - 1;
    if (count > 0) presentedOwners.set(ownerKey, count);
    else presentedOwners.delete(ownerKey);
    for (const listener of presentationListeners) listener();
  };
}

function subscribePresentation(listener: () => void): () => void {
  presentationListeners.add(listener);
  return () => presentationListeners.delete(listener);
}

export function useVoiceOwnerPresented(ownerKey: string | null): boolean {
  return useSyncExternalStore(
    subscribePresentation,
    () => ownerKey !== null && presentedOwners.has(ownerKey),
  );
}

export function backgroundVoiceInput() {
  for (const session of sessions.keys()) {
    if (
      session.ownerKey !== null &&
      !presentedOwners.has(session.ownerKey) &&
      voiceInputBlocksSubmission(session.state)
    )
      return session;
  }
  return null;
}

export function hasPresentedActiveVoiceInput(): boolean {
  for (const session of sessions.keys()) {
    if (
      session.ownerKey !== null &&
      presentedOwners.has(session.ownerKey) &&
      voiceInputBlocksSubmission(session.state)
    ) {
      return true;
    }
  }
  return false;
}
