/** What the hub says of a project for its page (`project.home`), and the goal a new one starts from. */
export interface ProjectHome {
  readonly project: string;
  readonly root: string;
  readonly intent: string;
  readonly parts: ReadonlyArray<{
    readonly name: string;
    readonly kind: string;
    readonly path: string;
  }>;
  readonly boards: ReadonlyArray<string>;
  /** Biggest first: the assembly. */
  readonly mech: ReadonlyArray<{
    readonly path: string;
    readonly name: string;
    readonly size: number;
  }>;
  /** The longest lead time of the last estimate; 0 when it named none. */
  readonly leadDays: number;
  readonly warnings: ReadonlyArray<string>;
  /** Left out by an older hub. */
  readonly readme?: string;
  /** What a save of the goal replaces; "" or left out where it cannot be saved from here. */
  readonly revision?: string;
}

export interface ProjectOffer {
  readonly buy: { readonly label: string; readonly tip: string; readonly thread: string } | null;
}

/** The headings agents look for in a goal (`session/composer.rs`, `intent_edit`). */
export const GOAL_TEMPLATE = "# Goal\n\n# Parts\n\n# Notes\n";

/** Whether the goal says anything beyond its headings. */
export const hasGoal = (intent: string): boolean =>
  intent.split("\n").some((line) => line.trim() !== "" && !line.trimStart().startsWith("#"));

/** Commits the project's own checkout has that `upstream` does not. */
export interface Unpushed {
  readonly count: number;
  readonly upstream: string;
}
