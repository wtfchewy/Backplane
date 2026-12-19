import { CheckIcon } from "lucide-react";
import { useGT } from "gt-react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { cn } from "~/lib/utils";
import { CatAvatar } from "../crew/CatAvatar";
import type { HubRow } from "@t3tools/backplane/settingsRows";
import { pressOnboarding, typeOnboarding, useOnboarding } from "./state";

/** The hub's cat control: a bot's name, its cat and the cat's color. */
export interface CatRow extends HubRow {
  readonly act: string;
  readonly look: number | null;
  readonly color: string;
  readonly presets: ReadonlyArray<{ readonly name: string; readonly color: string }>;
  readonly picked: boolean;
  readonly go: { readonly label: string } | null;
}

export const isCatRow = (row: HubRow): row is CatRow => row.kind === "cat";

export function CatStep({ row }: { readonly row: CatRow }) {
  const gt = useGT();
  const typed = useOnboarding((state) => state.typed);
  const pending = useOnboarding((state) => state.pending);
  const [nameField, colorField] = row.fields ?? [];
  if (!nameField || !colorField) return null;
  const name = typed[nameField.name] ?? nameField.value ?? "";
  const custom = typed[colorField.name] ?? colorField.value ?? "";
  const press = (value: string) => void pressOnboarding(row.act, value);
  const swatch =
    "relative size-7 shrink-0 cursor-pointer rounded-full border border-black/10 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:border-white/10";
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-5">
        <CatAvatar look={row.look} name={name} color={row.color} className="size-24" />
        <div className="flex flex-col items-start gap-2">
          <Button variant="outline" size="sm" onClick={() => press("shuffle")}>
            {gt`Different cat`}
          </Button>
          {row.picked ? (
            <Button variant="ghost-muted" size="sm" onClick={() => press("auto")}>
              {gt`The name's cat`}
            </Button>
          ) : null}
        </div>
      </div>
      <Label className="flex max-w-xs flex-col items-start gap-2">
        {gt`Name`}
        <Input
          value={name}
          maxLength={24}
          onChange={(event) => typeOnboarding(nameField.name, event.target.value)}
        />
      </Label>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{gt`Color`}</span>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={row.color ? "outline" : "secondary"}
            aria-pressed={!row.color}
            onClick={() => press("color\u001f")}
          >
            {gt`Its own`}
          </Button>
          {row.presets.map((preset) => {
            const on = preset.color.toLowerCase() === row.color.toLowerCase();
            return (
              <button
                key={preset.color}
                type="button"
                className={swatch}
                style={{ backgroundColor: preset.color }}
                title={preset.name}
                aria-label={preset.name}
                aria-pressed={on}
                onClick={() => press(`color\u001f${preset.color}`)}
              >
                {on ? (
                  <CheckIcon className="absolute inset-0 m-auto size-4 text-white drop-shadow-[0_0_2px_#000]" />
                ) : null}
              </button>
            );
          })}
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            press("custom");
          }}
        >
          <Input
            size="sm"
            className="w-28 font-mono"
            placeholder={colorField.hint ?? ""}
            aria-label={gt`Custom color`}
            value={custom}
            onChange={(event) => typeOnboarding(colorField.name, event.target.value)}
          />
          <Button type="submit" size="sm" variant="outline" disabled={!custom.trim()}>
            {gt`Use`}
          </Button>
        </form>
      </div>
      {row.note ? (
        <p
          className={cn(
            "text-sm text-muted-foreground",
            row.tone === "warn" && "text-warning-foreground",
          )}
        >
          {row.note}
        </p>
      ) : null}
      {row.go ? (
        <Button className="self-start" disabled={pending !== null} onClick={() => press("go")}>
          {row.go.label}
        </Button>
      ) : null}
    </div>
  );
}
