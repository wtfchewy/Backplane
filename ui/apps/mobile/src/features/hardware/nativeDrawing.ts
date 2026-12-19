import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ComponentType, Ref } from "react";
import type { NativeSyntheticEvent, ViewProps } from "react-native";

import type { DrawingHandle, DrawingStore, NativeDrawingEvents } from "./phoneEngine";

export interface DrawingPin {
  readonly id: string;
  /** Millimetres. */
  readonly x: number;
  readonly y: number;
  readonly text: string;
  /** What VoiceOver says. */
  readonly label: string;
  /** The place of a comment being written. */
  readonly draft: boolean;
}

type EventProps = {
  readonly [Name in keyof NativeDrawingEvents]: (
    event: NativeSyntheticEvent<NativeDrawingEvents[Name]>,
  ) => void;
};

type NativeDrawingProps = ViewProps &
  EventProps & {
    readonly ref?: Ref<DrawingHandle>;
    readonly solid: boolean;
    /** The points controls cover at the top and at the bottom: a fit keeps the drawing between them. */
    readonly covered: readonly [top: number, bottom: number];
    readonly pins: ReadonlyArray<DrawingPin>;
  };

/** Null in a build without the module, which then offers no drawings. */
export const drawingStore = requireOptionalNativeModule<DrawingStore>("BackplaneDrawing");

export const NativeDrawingView: ComponentType<NativeDrawingProps> | null =
  drawingStore === null ? null : requireNativeView<NativeDrawingProps>("BackplaneDrawing");
