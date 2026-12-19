import { msg } from "gt-react";
import {
  BoxIcon,
  ChartLineIcon,
  CircuitBoardIcon,
  CpuIcon,
  FactoryIcon,
  LayersIcon,
  ListIcon,
  RouteIcon,
  ShieldCheckIcon,
  WrenchIcon,
} from "lucide-react";

import type { HardwareView } from "@t3tools/backplane/views";

/** How each hardware view is named, and the key that opens it from an empty panel. */
export const HARDWARE_VIEW_META = {
  board: { label: msg("Board"), icon: CircuitBoardIcon, shortcut: "1" },
  schematic: { label: msg("Schematic"), icon: CpuIcon, shortcut: "2" },
  "3d": { label: msg("3D"), icon: BoxIcon, shortcut: "3" },
  mech: { label: msg("Mechanical"), icon: WrenchIcon, shortcut: "4" },
  gerbers: { label: msg("Gerbers"), icon: LayersIcon, shortcut: "5" },
  checks: { label: msg("Design checks"), icon: ShieldCheckIcon, shortcut: "6" },
  bom: { label: msg("Bill of materials"), icon: ListIcon, shortcut: "7" },
  life: { label: msg("Part lifecycle"), icon: ChartLineIcon, shortcut: "8" },
  fab: { label: msg("Fab limits"), icon: FactoryIcon, shortcut: "9" },
  plan: { label: msg("Routing plan"), icon: RouteIcon, shortcut: "0" },
} as const satisfies Record<HardwareView, unknown>;
