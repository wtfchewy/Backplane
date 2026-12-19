import { useGT } from "gt-react";
import { ListChecksIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

import {
  ComposerControl,
  ComposerControlIcon,
  type ComposerControlSize,
} from "~/components/chat/ComposerControl";
import { useComposerMenuProps } from "~/components/chat/composerEventScope";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "~/components/ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { showRefusal } from "../threads/failed";
import { currentPlan, setPlan, watchPlans, type PlanChoice } from "@t3tools/backplane/plan";

/** Beside the model: whether the agent proposes a plan before it edits. */
export function PlanControl(props: {
  readonly thread: string;
  readonly size: ComposerControlSize;
}) {
  const gt = useGT();
  const layer = useComposerMenuProps();
  const choice = useSyncExternalStore(watchPlans, () => currentPlan(props.thread));
  const on = choice !== "off";
  const label = choice === "once" ? gt`Plan this turn` : gt`Plan`;
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <ComposerControl
                  size={props.size}
                  className={cn("ps-1.5", on && "text-violet-600! dark:text-violet-300!")}
                  aria-label={gt`Plan before editing`}
                />
              }
            />
          }
        >
          <ComposerControlIcon
            icon={ListChecksIcon}
            size={props.size}
            {...(on ? { className: "text-current" } : {})}
          />
          <span data-composer-control-label className={on ? undefined : "sr-only"}>
            {label}
          </span>
        </TooltipTrigger>
        <TooltipPopup side="top">{gt`Plan before editing (Shift+Tab)`}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="start" {...layer}>
        <MenuRadioGroup
          value={choice}
          onValueChange={(next: PlanChoice) => {
            setPlan(props.thread, next).catch(showRefusal(gt`Plan mode did not change`));
          }}
        >
          <MenuGroup>
            <MenuGroupLabel>{gt`Plan before editing`}</MenuGroupLabel>
            <MenuRadioItem closeOnClick value="off">{gt`Off`}</MenuRadioItem>
            <MenuRadioItem closeOnClick value="once">{gt`This turn`}</MenuRadioItem>
            <MenuRadioItem closeOnClick value="always">{gt`Always`}</MenuRadioItem>
          </MenuGroup>
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
