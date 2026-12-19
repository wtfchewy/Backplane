/** The shortcuts a person changed, kept by this browser. A command with none has its defaults. */
import type {
  KeybindingRule,
  ServerRemoveKeybindingInput,
  ServerUpsertKeybindingInput,
} from "@t3tools/contracts";
import { MAX_KEYBINDINGS_COUNT } from "@t3tools/contracts";
import {
  compileResolvedKeybindingRule,
  compileResolvedKeybindingsConfig,
  DEFAULT_KEYBINDINGS,
  mergeWithDefaultKeybindings,
} from "@t3tools/shared/keybindings";

type Rules = ReadonlyArray<KeybindingRule>;

const ruleOf = ({ key, command, when }: ServerRemoveKeybindingInput): KeybindingRule =>
  when === undefined ? { key, command } : { key, command, when };

const isSame = (left: KeybindingRule, right: KeybindingRule) =>
  left.command === right.command &&
  left.key === right.key &&
  (left.when ?? "") === (right.when ?? "");

export const resolveKeybindings = (changed: Rules) =>
  mergeWithDefaultKeybindings(compileResolvedKeybindingsConfig(changed));

/** Null when the shortcut cannot be read. */
export function withKeybinding(changed: Rules, input: ServerUpsertKeybindingInput): Rules | null {
  const rule = ruleOf(input);
  if (!compileResolvedKeybindingRule(rule)) return null;
  const replaced = input.replace ? ruleOf(input.replace) : null;
  const isGone = (entry: KeybindingRule) =>
    isSame(entry, rule) || (replaced !== null && isSame(entry, replaced));
  // One changed shortcut replaces all of its command's defaults, so the others are kept with it.
  const siblings = changed.some((entry) => entry.command === rule.command)
    ? []
    : DEFAULT_KEYBINDINGS.filter((entry) => entry.command === rule.command && !isGone(entry));
  return [...siblings, ...changed.filter((entry) => !isGone(entry)), rule].slice(
    -MAX_KEYBINDINGS_COUNT,
  );
}

export const withoutKeybinding = (changed: Rules, input: ServerRemoveKeybindingInput): Rules =>
  changed.filter((entry) => !isSame(entry, ruleOf(input)));
