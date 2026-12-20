// Avoid RN/navigation imports so node checks do not load their untranspiled Flow.

export type NativeTopScrollEdgeEffect = "automatic" | "hard" | "hidden";
export type NativeHeaderScrollEdgeEffects = {
  readonly top: NativeTopScrollEdgeEffect;
  readonly bottom: "hidden";
  readonly left: "hidden";
  readonly right: "hidden";
};

/** No backing behind the header: content scrolls under the bar's glass items bare. */
export function nativeHeaderScrollEdgeEffects(
  _os: string,
  _version: number | string,
): NativeHeaderScrollEdgeEffects {
  return {
    top: "hidden",
    bottom: "hidden",
    left: "hidden",
    right: "hidden",
  };
}
