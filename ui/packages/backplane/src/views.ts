/** The drawings a thread can open beside its chat, named as the hub names them. */
export const DRAWINGS = ["board", "schematic", "3d", "mech", "gerbers"] as const;
export type Drawing = (typeof DRAWINGS)[number];

/** The panels about a KiCad project, named as the hub names them (docs/MANAGEMENT.md). */
export const DESIGN_PANELS = ["checks", "bom", "life", "fab", "plan"] as const;
export type DesignPanelId = (typeof DESIGN_PANELS)[number];

/** Every hardware view a thread can open beside its chat. */
export const HARDWARE_VIEWS = [...DRAWINGS, ...DESIGN_PANELS] as const;
export type HardwareView = (typeof HARDWARE_VIEWS)[number];

export const isDrawing = (view: HardwareView): view is Drawing =>
  DRAWINGS.includes(view as Drawing);

export const isHardwareView = (value: unknown): value is HardwareView =>
  HARDWARE_VIEWS.includes(value as HardwareView);

/** What the hub says a project has sources for (`viewer.rail`'s `has`). */
export interface HardwareSources {
  readonly board?: boolean;
  readonly schematic?: boolean;
  readonly mech?: boolean;
  readonly gerbers?: boolean;
}

/** The views worth offering: a board also has its 3D model, and a KiCad project its panels. */
export function hardwareViewsOf(has: HardwareSources): ReadonlyArray<HardwareView> {
  const drawings = DRAWINGS.filter((view) => has[view === "3d" ? "board" : view] === true);
  const designed = has.board === true || has.schematic === true;
  return [...drawings, ...(designed ? DESIGN_PANELS : [])];
}

/** The hub's stand-in thread for a project, so its board opens before the first message. */
export const projectHomeThread = (projectId: string) => `project-home-${projectId}`;

export const isProjectHome = (thread: string) => thread.startsWith("project-home-");

/** The parts of a picked item, from the hub's `title;name=value;…` text. */
export interface PickedItem {
  readonly title: string;
  readonly facts: ReadonlyArray<{ readonly name: string; readonly value: string }>;
}

export function pickedItemOf(info: string): PickedItem | null {
  const [title, ...rest] = info.split(";").filter((part) => part !== "");
  if (title === undefined) return null;
  return {
    title,
    // `g` is the hub's own group id.
    facts: rest.flatMap((part) => {
      const at = part.indexOf("=");
      const name = at > 0 ? part.slice(0, at) : part;
      return name === "g" ? [] : [{ name, value: at > 0 ? part.slice(at + 1) : "" }];
    }),
  };
}

/** What else to light up with a picked item: the rest of its part, and of its net. */
export function probesOf(item: PickedItem): ReadonlyArray<{ name: "ref" | "net"; value: string }> {
  const fact = (...names: string[]) =>
    item.facts.find((entry) => names.includes(entry.name) && entry.value !== "")?.value;
  const ref = fact("ref", "symbol");
  const net = fact("net");
  return [
    ...(ref === undefined ? [] : [{ name: "ref" as const, value: ref }]),
    ...(net === undefined ? [] : [{ name: "net" as const, value: net }]),
  ];
}
