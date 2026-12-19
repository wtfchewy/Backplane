import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { GitCompareArrowsIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Spinner } from "~/components/ui/spinner";
import { useOpenDesignChange } from "./openDesignFile";

/** Beside a changed board, schematic or model: shows the change as a drawing. */
export function DesignChangeButton(props: {
  readonly threadRef: ScopedThreadRef;
  readonly path: string;
}) {
  const gt = useGT();
  const [opening, setOpening] = useState(false);
  const label = gt`See what changed in the drawing`;
  const openChange = useOpenDesignChange(props.threadRef);
  const open = () => {
    setOpening(true);
    void openChange(props.path).then(() => setOpening(false));
  };
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          size="xs"
          variant="outline"
          className="ms-1.5"
          aria-label={label}
          disabled={opening}
          onClick={(event) => {
            event.stopPropagation();
            open();
          }}
        />
      }
    >
      {opening ? <Spinner /> : <GitCompareArrowsIcon />}
      {gt`Drawing`}
    </SharedTooltipTrigger>
  );
}
