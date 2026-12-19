import type { HardwareView } from "@t3tools/backplane/views";
import { msg } from "gt-react-native";
import type { SFSymbol } from "expo-symbols";

export const HARDWARE_VIEW_META = {
  board: { label: msg("Board"), icon: "cpu" },
  schematic: { label: msg("Schematic"), icon: "point.3.connected.trianglepath.dotted" },
  "3d": { label: msg("3D"), icon: "cube" },
  mech: { label: msg("Mechanical"), icon: "wrench.and.screwdriver" },
  gerbers: { label: msg("Gerbers"), icon: "square.3.layers.3d" },
  checks: { label: msg("Design checks"), icon: "checkmark.shield" },
  bom: { label: msg("Bill of materials"), icon: "list.bullet" },
  life: { label: msg("Part lifecycle"), icon: "chart.xyaxis.line" },
  fab: { label: msg("Fab limits"), icon: "ruler" },
  plan: { label: msg("Routing plan"), icon: "point.topleft.down.to.point.bottomright.curvepath" },
} as const satisfies Record<HardwareView, { readonly label: unknown; readonly icon: SFSymbol }>;
