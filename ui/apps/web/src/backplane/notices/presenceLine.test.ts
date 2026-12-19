import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";

import type { HubPresence } from "@t3tools/backplane/hub";
import { presenceWords } from "./PresenceLine";

/** `gt` with no translation: the template with its values in place. */
const gt = ((strings: TemplateStringsArray, ...values: ReadonlyArray<Record<string, string>>) =>
  strings.reduce(
    (text, part, index) => `${text}${Object.values(values[index - 1] ?? {}).join("")}${part}`,
  )) as unknown as Parameters<typeof presenceWords>[1];

const said = (label_key: string) =>
  presenceWords(
    {
      label_key,
      args: [
        { k: "bot", v: "Bub" },
        { k: "home", v: "Desk" },
        { k: "to", v: "Shed" },
      ],
    } as unknown as HubPresence,
    gt,
  );

const catalog = readFileSync(new URL("../../../../../../i18n/en.msg", import.meta.url), "utf8");
const keys = [...catalog.matchAll(/^(presence\.(?:asleep|unreachable|restarting|mov)\S*) =/gm)].map(
  ([, key]) => key!,
);

it("has words for every state the hub can name", () => {
  expect(keys.length).toBeGreaterThan(20);
  const plain = said("presence.move.failed.out");
  for (const key of keys) {
    expect(said(key), key).toContain("Bub");
    if (/^presence\.move\.failed\.(?!out$)./.test(key)) expect(said(key), key).not.toBe(plain);
  }
});

it("says nothing about an assistant that is there, or a state it does not know", () => {
  expect(said("presence.awake")).toBeNull();
  expect(said("presence.napping")).toBeNull();
});
