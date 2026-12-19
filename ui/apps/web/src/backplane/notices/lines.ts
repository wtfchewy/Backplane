/** The hub's lines, in the form this person reads times in. */
import type { HubLineArg } from "@t3tools/backplane/hub";
import { lineValues, momentIn } from "@t3tools/backplane/lines";

import { timestampLocale } from "~/timestampFormat";

export const momentOf = (at: number): string => momentIn(timestampLocale, at);

export const valuesOf = (args: ReadonlyArray<HubLineArg>) => lineValues(timestampLocale, args);
