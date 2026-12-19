/** The board project's panels that have something waiting, with how much. */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react";

import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import { cn } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";

import { HARDWARE_VIEW_META } from "../viewers/hardwareViewMeta";
import { DESIGN_PANELS } from "@t3tools/backplane/views";
import { badgeOf } from "@t3tools/backplane/hardware/model";
import { TONE_TEXT } from "./parts";
import { useDesign } from "./useDesign";

export function DesignSection({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const messages = useMessages();
  const { panels } = useDesign(threadRef.threadId);
  const open = useRightPanelStore((store) => store.openHardware);
  const rows = DESIGN_PANELS.flatMap((panel) => {
    const badge = badgeOf(panels[panel]);
    return badge ? [{ panel, badge }] : [];
  });
  if (rows.length === 0) return null;
  return (
    <ThreadDetailsSection headingId="thread-details-design-heading" title={gt`Board project`}>
      <ul className="flex flex-col">
        {rows.map(({ panel, badge }) => {
          const { icon: Icon, label } = HARDWARE_VIEW_META[panel];
          return (
            <li key={panel}>
              <button
                type="button"
                onClick={() => open(threadRef, panel)}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left outline-none hover:bg-black/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset dark:hover:bg-white/[0.08]"
              >
                <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate font-medium text-[13px] text-foreground/80">
                  {messages(label)}
                </span>
                <span className={cn("shrink-0 text-xs tabular-nums", TONE_TEXT[badge.tone])}>
                  {badge.text}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </ThreadDetailsSection>
  );
}
