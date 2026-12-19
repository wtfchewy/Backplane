/** Which hardware an agent's tool works on, from its name, so its line in the chat says so. */
export type HardwareToolKind = "board" | "model" | "parts";

const WORDS: ReadonlyArray<readonly [HardwareToolKind, ReadonlySet<string>]> = [
  ["parts", new Set(["bom", "order", "part", "parts", "sourcing", "jlcpcb", "lcsc", "digikey"])],
  ["model", new Set(["freecad", "solidcraft", "cad", "mech"])],
  [
    "board",
    new Set([
      "kicad",
      "tscircuit",
      "altium",
      "pcb",
      "schematic",
      "viewer",
      "gerber",
      "drc",
      "erc",
      "design",
      "fab",
    ]),
  ],
];

/** `mcp__kicad__edit_board` and `kicad_edit` read alike; words that only resemble one do not count. */
export function hardwareToolKind(toolName: string | null | undefined): HardwareToolKind | null {
  const words = (toolName ?? "").toLowerCase().split(/[^a-z0-9]+/u);
  return WORDS.find(([, names]) => words.some((word) => names.has(word)))?.[0] ?? null;
}

/** The hub's own line for a saved board, schematic or model (`present/thread.rs` writes it in English). */
export const isDesignChangeNotice = (text: string): boolean =>
  /^Design change(?: · |$)/u.test(text);
