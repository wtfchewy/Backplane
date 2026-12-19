/** Picks an earlier version of the design: a turn, a branch or tag, or a commit. */
import { useGT } from "gt-react";
import { GitCompareArrowsIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "~/components/ui/menu";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { cn } from "~/lib/utils";

import type { HubConnection } from "@t3tools/backplane/hub";
import { designVersions } from "@t3tools/backplane/hardware/comparison";
import type { DesignVersion } from "@t3tools/backplane/hardware/viewer";

/** Two branches can be at one commit. */
const keyOf = (version: DesignVersion) => `${version.kind}:${version.label}:${version.commit}`;

export function VersionMenu({
  hub,
  thread,
  label,
  chosen,
  onChoose,
}: {
  readonly hub: HubConnection;
  readonly thread: string;
  readonly label: string;
  readonly chosen: DesignVersion | null;
  readonly onChoose: (version: DesignVersion | null) => void;
}) {
  const gt = useGT();
  const [versions, setVersions] = useState<ReadonlyArray<DesignVersion> | null>(null);
  const groups = [
    { label: gt`Turns`, kinds: ["snap"] },
    { label: gt`Other versions`, kinds: ["head", "base", "branch", "tag"] },
    { label: gt`Saved changes`, kinds: ["commit"] },
  ].map((group) => ({
    ...group,
    versions: (versions ?? []).filter((version) => group.kinds.includes(version.kind)),
  }));
  return (
    <Menu
      onOpenChange={(open) => {
        if (open) void designVersions(hub, thread).then(setVersions, () => setVersions([]));
      }}
    >
      <SharedTooltipTrigger
        label={label}
        render={
          <MenuTrigger
            render={
              <Button
                variant="ghost-muted"
                size="icon-sm"
                aria-label={label}
                className={cn(chosen && "text-primary")}
              />
            }
          />
        }
      >
        <GitCompareArrowsIcon />
      </SharedTooltipTrigger>
      <MenuPopup align="end" className="max-w-72">
        {versions === null ? (
          <MenuItem disabled>{gt`Loading…`}</MenuItem>
        ) : versions.length === 0 ? (
          <MenuItem disabled>{gt`No earlier versions`}</MenuItem>
        ) : (
          <MenuRadioGroup
            value={chosen ? keyOf(chosen) : ""}
            onValueChange={(value: string) =>
              onChoose(versions.find((version) => keyOf(version) === value) ?? null)
            }
          >
            <MenuRadioItem closeOnClick value="">
              {gt`Do not compare`}
            </MenuRadioItem>
            {groups.map((group) =>
              group.versions.length === 0 ? null : (
                <MenuGroup key={group.label}>
                  <MenuGroupLabel>{group.label}</MenuGroupLabel>
                  {group.versions.map((version) => (
                    <MenuRadioItem closeOnClick key={keyOf(version)} value={keyOf(version)}>
                      <span className="truncate" title={version.label}>
                        {version.label}
                      </span>
                    </MenuRadioItem>
                  ))}
                </MenuGroup>
              ),
            )}
          </MenuRadioGroup>
        )}
      </MenuPopup>
    </Menu>
  );
}
