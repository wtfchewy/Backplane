// The 3D camera's named views.

export type SolidViewName = "fit" | "iso" | "top" | "bottom" | "front" | "right" | "back" | "left";

export const SOLID_VIEW_PRESETS: ReadonlyArray<{ id: SolidViewName; label: string }> = [
  { id: "fit", label: "Fit" },
  { id: "iso", label: "Iso" },
  { id: "top", label: "Top" },
  { id: "bottom", label: "Bottom" },
  { id: "front", label: "Front" },
  { id: "right", label: "Right" },
  { id: "back", label: "Back" },
  { id: "left", label: "Left" },
];

/** Camera (yaw, pitch) in radians matching native/gpui/src/viewers/solid.rs Camera::named. */
export function solidViewAngles(view: SolidViewName): { yaw: number; pitch: number } {
  switch (view) {
    case "top":
      return { yaw: 0, pitch: Math.PI * 0.499 };
    case "bottom":
      return { yaw: 0, pitch: -Math.PI * 0.499 };
    case "front":
      return { yaw: 0, pitch: 0 };
    case "right":
      return { yaw: Math.PI * 0.5, pitch: 0 };
    case "back":
      return { yaw: Math.PI, pitch: 0 };
    case "left":
      return { yaw: -Math.PI * 0.5, pitch: 0 };
    case "iso":
    case "fit":
    default:
      return { yaw: 0.6, pitch: 0.7 };
  }
}
