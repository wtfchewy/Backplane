/** The native view a hardware drawing is drawn in, joined to the viewer that watches the hub. */
import type { HubConnection } from "@t3tools/backplane/hub";
import type { HardwareViewer } from "@t3tools/backplane/hardware/viewer";
import { useGT } from "gt-react-native";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { processColor, StyleSheet } from "react-native";

import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { drawingStore, NativeDrawingView, type DrawingPin } from "./nativeDrawing";
import {
  phoneEngine,
  type DrawingHandle,
  type PhoneEngine,
  type PhoneLook,
  type SolidBody,
} from "./phoneEngine";

const numbers = new WeakMap<HubConnection, number>();
let connections = 0;

function numberOf(hub: HubConnection): number {
  const known = numbers.get(hub);
  if (known !== undefined) return known;
  numbers.set(hub, ++connections);
  return connections;
}

function channelsOf(color: string): readonly [number, number, number] {
  const argb = processColor(color);
  const value = typeof argb === "number" ? argb : 0;
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function DrawingStage(props: {
  readonly viewer: HardwareViewer<PhoneLook>;
  readonly visible: boolean;
  readonly shown: boolean;
  readonly covered: readonly [top: number, bottom: number];
  readonly pins: ReadonlyArray<DrawingPin>;
  readonly onPin: (id: string) => void;
  /** This device cannot draw. */
  readonly onNoGraphics: () => void;
  readonly onBodies: (bodies: ReadonlyArray<SolidBody>) => void;
}) {
  const gt = useGT();
  const { viewer, visible } = props;
  const { themeAppearance, themeVariables } = useAppearancePreferences();
  const background = themeVariables["--color-screen"];
  const view = useRef<DrawingHandle>(null);
  const engine = useRef<PhoneEngine | null>(null);
  const [ready, setReady] = useState(false);
  const words = useEffectEvent(() => ({
    parts: (done: number, of: number) => gt`${{ done }} of ${{ of }} parts`,
    pieces: gt`Some of this drawing did not arrive.`,
    model: gt`This model could not be read.`,
  }));
  const onBodies = useEffectEvent(props.onBodies);

  useEffect(() => {
    const native = view.current;
    if (!ready || !native || !drawingStore) return;
    const store = drawingStore;
    return viewer.mount((on) => {
      const made = phoneEngine({
        view: native,
        store,
        hub: numberOf(viewer.hub),
        source: () => viewer.source,
        words: words(),
        on,
        onBodies: (bodies) => onBodies(bodies),
      });
      engine.current = made;
      return made;
    });
  }, [viewer, ready]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the native view cannot read the theme itself
  useEffect(() => {
    viewer.setTheme(themeAppearance === "light", channelsOf(background));
  }, [viewer, themeAppearance, background]);
  useEffect(() => {
    if (!ready || !visible) return;
    void viewer.start();
    return () => viewer.stop();
  }, [viewer, ready, visible]);

  if (!NativeDrawingView) return null;
  return (
    <NativeDrawingView
      ref={view}
      solid={viewer.solid}
      covered={props.covered}
      pins={props.pins}
      style={[StyleSheet.absoluteFill, { opacity: props.shown ? 1 : 0 }]}
      onReady={({ nativeEvent }) => (nativeEvent.metal ? setReady(true) : props.onNoGraphics())}
      onPlot={({ nativeEvent }) => engine.current?.heard.onPlot(nativeEvent)}
      onModel={({ nativeEvent }) => engine.current?.heard.onModel(nativeEvent)}
      onParts={({ nativeEvent }) => engine.current?.heard.onParts(nativeEvent)}
      onPick={({ nativeEvent }) => engine.current?.heard.onPick(nativeEvent)}
      onHold={({ nativeEvent }) => engine.current?.heard.onHold(nativeEvent)}
      onMove={({ nativeEvent }) => engine.current?.heard.onMove(nativeEvent)}
      onFailure={({ nativeEvent }) => engine.current?.heard.onFailure(nativeEvent)}
      onPin={({ nativeEvent }) => props.onPin(nativeEvent.id)}
    />
  );
}
