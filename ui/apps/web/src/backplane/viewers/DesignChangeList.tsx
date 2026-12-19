import type { ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useState } from "react";

import { PierreEntryIcon } from "~/components/chat/PierreEntryIcon";
import { Spinner } from "~/components/ui/spinner";
import { useTheme } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";

import type { DesignChange } from "./designChanges";
import { isDesignFile } from "@t3tools/backplane/hardware/designFile";
import { useOpenDesignChange } from "./openDesignFile";

const ROW = "flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm";

/** The boards, schematics and models a thread changed, each opened as a drawing of the change. */
export function DesignChangeList(props: {
  readonly threadRef: ScopedThreadRef;
  readonly changes: ReadonlyArray<DesignChange>;
}) {
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const open = useOpenDesignChange(props.threadRef);
  const [opening, setOpening] = useState<string | null>(null);
  const said = { added: gt`Added`, changed: gt`Changed`, removed: gt`Removed` };
  return (
    <section
      aria-label={gt`Design`}
      className="max-h-1/2 shrink-0 overflow-y-auto border-border/60 border-b p-2"
    >
      <h3 className="px-2 pb-1 font-medium text-muted-foreground text-xs">
        <T>Design</T>
      </h3>
      <ul>
        {props.changes.map(({ path, how }) => {
          const content = (
            <>
              <PierreEntryIcon
                pathValue={path}
                kind="file"
                theme={resolvedTheme}
                className="size-4 shrink-0"
              />
              <span className="min-w-0 flex-1 truncate" title={path}>
                {path}
              </span>
              {opening === path ? <Spinner className="size-3.5" /> : null}
              <span className="shrink-0 text-muted-foreground text-xs">{said[how]}</span>
            </>
          );
          return (
            <li key={path}>
              {how !== "removed" && isDesignFile(path) ? (
                <button
                  type="button"
                  className={cn(
                    ROW,
                    "cursor-pointer outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  )}
                  onClick={() => {
                    setOpening(path);
                    void open(path).then(() => setOpening(null));
                  }}
                >
                  {content}
                </button>
              ) : (
                <div className={ROW}>{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
