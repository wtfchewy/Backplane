/** Lines the hub hands a client to say: their values, written in the person's own form. */
import type { HubLineArg } from "./hub.ts";

type Locale = Intl.LocalesArgument;

/** A moment that may be days away: "Dec 22, 14:30". */
export const momentIn = (locale: Locale, at: number): string =>
  new Date(at).toLocaleString(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

function textOf(locale: Locale, { v, as }: HubLineArg): string {
  if (typeof v !== "number") return v;
  if (as === "time") {
    return new Date(v).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  }
  return as === "datetime" ? momentIn(locale, v) : String(v);
}

/** Reads a line's values by name, and says when one the words need is missing. */
export function lineValues(locale: Locale, args: ReadonlyArray<HubLineArg>) {
  const held = new Map(args.map((arg) => [arg.k, textOf(locale, arg)]));
  return {
    get: (name: string) => held.get(name) ?? "",
    has: (...names: ReadonlyArray<string>) => names.every((name) => held.get(name)),
  };
}
