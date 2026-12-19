import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { mSource, msg, useGT, useMessages } from "gt-react";
import { MicIcon } from "lucide-react";
import { useEffect, useEffectEvent, type PointerEvent } from "react";

import { VoiceInputErrorPill } from "./VoiceInputErrorPill";
import { VoiceLevelLine } from "./VoiceLevelLine";
import { VoiceInputPill } from "./VoiceInputPill";
import type { MessageResolver } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import { useHubVoiceSession } from "~/speech/useEnvironmentSpeechInput";
import {
  IDLE_VOICE_STATE,
  SILENT_LEVEL_HISTORY,
  useVoiceInputSessionSnapshot,
} from "~/speech/voiceInputSession";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const keepFocus = (event: PointerEvent) => event.preventDefault();

/** One short status line per phase; also mirrored into the preview annotation editor. */
export function resolveSpeechPresentation(
  state: VoiceInputState,
  resolve: MessageResolver = mSource,
): { status: string | null; active: boolean } {
  switch (state.phase) {
    case "idle":
      return { status: null, active: false };
    case "error":
      return { status: state.error ?? resolve(msg("Voice input failed")), active: false };
    case "preparing":
      return {
        status: resolve(msg("Starting…")),
        active: true,
      };
    case "recording":
      return {
        status: resolve(msg({ context: "voice input status" })`Recording`),
        active: true,
      };
    case "transcribing":
    case "post-processing":
      return { status: resolve(msg("Transcribing…")), active: true };
  }
}

/** The recording-stop square, the same shape as the composer's Interrupt glyph. */
export function StopGlyph() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="currentColor"
      aria-hidden="true"
      className="size-3 text-destructive"
    >
      <rect x="2" y="2" width="8" height="8" rx="1.5" />
    </svg>
  );
}

type SpeechControlsProps = {
  state: VoiceInputState;
  shortcutLabel?: string | null | undefined;
  disabled?: boolean | undefined;
  /** Compact matches the `xs` buttons beside text-field editors. */
  size?: "default" | "compact" | undefined;
  /**
   * Errors report in `ComposerSpeechNotice`, floating beside this control, so the control keeps
   * one size in every state.
   */
  floatingStatus?: boolean | undefined;
  onStart(): void;
  onStop(): void;
};

/**
 * The one dictation control: a mic that becomes Stop while it records and a spinner while
 * dictation starts or the transcript is on its way. It never moves or grows.
 */
function ComposerSpeechButton(props: SpeechControlsProps) {
  const gt = useGT();
  const m = useMessages();
  const { phase } = props.state;
  if (phase === "error" && !props.floatingStatus) return null;
  const recording = phase === "recording";
  // With its notice floating, a failed dictation leaves the mic ready to record again.
  const idle = phase === "idle" || phase === "error";
  // A failed transcription keeps its audio, so the next press retries it instead of recording.
  const retries = phase === "error" && props.state.errorCode === "transcription-failed";
  const label = idle
    ? retries
      ? gt`Retry transcription`
      : gt`Start voice input`
    : recording
      ? gt`Stop voice input`
      : (resolveSpeechPresentation(props.state, m).status ?? "");
  const showsShortcut = (idle || recording) && props.shortcutLabel;
  const onClick = () => {
    if (recording) props.onStop();
    else if (idle && !props.disabled) props.onStart();
  };

  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          size={props.size === "compact" ? "icon-xs" : "icon-sm"}
          variant="ghost"
          aria-label={label}
          aria-busy={!idle && !recording ? true : undefined}
          aria-disabled={!idle && !recording ? true : undefined}
          disabled={idle && props.disabled}
          onPointerDown={keepFocus}
          onClick={onClick}
          className="shrink-0"
        />
      }
      label={
        <>
          <div>
            {label}
            {showsShortcut ? ` (${props.shortcutLabel})` : ""}
          </div>
          {recording ? <div>{gt`Esc discards the recording`}</div> : null}
        </>
      }
    >
      {idle ? <MicIcon /> : recording ? <StopGlyph /> : <Spinner aria-hidden size="sm" />}
    </SharedTooltipTrigger>
  );
}

/** Every dictation state for one editor: the mic and its error. */
export function ComposerSpeechControls(props: SpeechControlsProps & { onCancel(): void }) {
  const gt = useGT();
  // With a floating status, ComposerSpeechNotice shows (and clears) the note instead.
  const heardNothing = useQuietNoSpeech(
    props.floatingStatus ? IDLE_VOICE_STATE : props.state,
    props.onCancel,
  );
  if (props.floatingStatus) return <ComposerSpeechButton {...props} />;
  if (heardNothing) {
    return (
      <VoiceInputPill size={props.size}>
        <span role="status" className="px-3 text-sm text-muted-foreground">
          {gt`No speech heard`}
        </span>
      </VoiceInputPill>
    );
  }
  if (props.state.phase === "error") {
    return (
      <VoiceInputErrorPill
        size={props.size}
        error={props.state.error}
        errorAction={props.state.errorAction}
        errorCode={props.state.errorCode}
        disabled={props.disabled ?? false}
        cancelShortcutLabel="Esc"
        onRetry={props.onStart}
        onDismiss={props.onCancel}
      />
    );
  }
  return <ComposerSpeechButton {...props} />;
}

/** Subscribe here so microphone levels never re-render the editor. */
export function ComposerDictationLevel(props: {
  ownerKey: string;
  live: boolean;
  /** `row` fills an empty draft; `pill` is the short meter that floats above the editor. `compact` shares the controls row. */
  size?: "row" | "pill" | "compact";
}) {
  const session = useHubVoiceSession();
  const { target } = useVoiceInputSessionSnapshot(session);
  const owns = session !== null && target?.ownerKey === props.ownerKey;
  // After Stop the bars hold their last shape, dimmed, until the transcript takes their place.
  return (
    <VoiceLevelLine
      subscribe={owns ? session.subscribeLevel : undefined}
      history={session?.getLevelHistory() ?? SILENT_LEVEL_HISTORY}
      fadeEdges
      className={cn(
        "text-foreground",
        props.size === "pill"
          ? "h-5 w-40 shrink-0"
          : props.size === "compact"
            ? "h-5 min-w-6 flex-1"
            : "h-8 w-full",
        !props.live && "opacity-50",
      )}
    />
  );
}

export function ComposerDictationLevelPill(props: { ownerKey: string; live: boolean }) {
  return (
    // The capsule is translucent; this backs it so the conversation under it does not show through.
    <div className="rounded-full bg-popover shadow-lg">
      <VoiceInputPill>
        <span className="flex items-center px-3">
          <ComposerDictationLevel size="pill" ownerKey={props.ownerKey} live={props.live} />
        </span>
      </VoiceInputPill>
    </div>
  );
}

/**
 * Silence is not a failure: its note is quiet and clears itself. True while `state` is that note,
 * which `onDismiss` ends after a moment.
 */
export function useQuietNoSpeech(state: VoiceInputState, onDismiss: () => void): boolean {
  const heardNothing = state.phase === "error" && state.errorCode === "no-speech";
  const dismiss = useEffectEvent(onDismiss);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer clears the "no speech" note
  useEffect(() => {
    if (!heardNothing) return;
    const timer = window.setTimeout(dismiss, 2_500);
    return () => window.clearTimeout(timer);
  }, [heardNothing]);
  return heardNothing;
}

/**
 * What dictation has to say while its control stays put: a failure and how to recover. Null when
 * there is nothing to say.
 */
export function ComposerSpeechNotice(props: {
  state: VoiceInputState;
  disabled?: boolean;
  onStart(): void;
  onCancel(): void;
}) {
  const gt = useGT();

  const { phase } = props.state;
  const heardNothing = useQuietNoSpeech(props.state, props.onCancel);

  const content = heardNothing ? (
    <VoiceInputPill>
      <span role="status" className="px-3 text-sm text-muted-foreground">
        {gt`No speech heard`}
      </span>
    </VoiceInputPill>
  ) : phase === "error" ? (
    <VoiceInputErrorPill
      error={props.state.error}
      errorAction={props.state.errorAction}
      errorCode={props.state.errorCode}
      disabled={props.disabled ?? false}
      cancelShortcutLabel="Esc"
      onRetry={props.onStart}
      onDismiss={props.onCancel}
    />
  ) : null;
  // The capsules are translucent; this backs them so text under the notice does not show through.
  return content ? (
    <div className="absolute end-0 bottom-full z-20 mb-2 w-max max-w-[min(22rem,100%)] rounded-full bg-popover shadow-lg">
      {content}
    </div>
  ) : null;
}
