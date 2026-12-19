/** The hub's answer to `update.status`. `line` is the sentence to show, "" `version` means none. */
export interface HubUpdate {
  readonly version: string;
  readonly current: string;
  readonly state: string;
  readonly line: string;
}

export interface HubUpdateButton {
  readonly icon: "available" | "downloading" | "downloaded" | "checking";
  /** What a press asks the hub for; null while it is already at work. */
  readonly press: "app.update" | "update.now" | null;
}

/** What to offer for an update, or null when the hub has nothing to install. */
export function updateButton(update: HubUpdate | null): HubUpdateButton | null {
  if (update === null || update.version === "" || update.version === update.current) return null;
  switch (update.state) {
    case "downloading":
      return { icon: "downloading", press: null };
    case "installing":
    case "restarting":
    case "updating":
      return { icon: "checking", press: null };
    // Downloaded, and held back by running turns: those go on after the restart.
    case "waiting":
      return { icon: "downloaded", press: "update.now" };
    case "package":
    case "manual":
    case "updated":
    case "skipped":
      return null;
    default:
      return { icon: "available", press: "app.update" };
  }
}
