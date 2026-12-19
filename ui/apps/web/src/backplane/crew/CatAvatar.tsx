import { useEffect, useState } from "react";

import { cn } from "~/lib/utils";
import { useLiveHub } from "../viewers/useHardwareViews";
import { catOf, type CatMood, type CatPart } from "@t3tools/backplane/cat";

/** A bot's cat at rest. Its place is kept while the drawing loads. */
export function CatAvatar(props: {
  readonly look?: number | null;
  /** Says which cat when there is no look: the one the hub gives this name. */
  readonly name?: string;
  readonly color: string;
  readonly mood?: CatMood;
  readonly className?: string;
}) {
  const { look = null, name = "", color, mood = "idle" } = props;
  const hub = useLiveHub();
  const [parts, setParts] = useState<ReadonlyArray<CatPart>>([]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub for the drawing of this cat
  useEffect(() => {
    if (!hub) return;
    let current = true;
    void catOf(hub, look ?? { name }, color, mood).then(
      (next) => {
        if (current) setParts(next);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [hub, look, name, color, mood]);
  return (
    <svg aria-hidden viewBox="0 0 64 64" className={cn("size-5 shrink-0", props.className)}>
      {parts.map((part, index) => (
        <path
          // The parts of one drawing never move or change places.
          // oxlint-disable-next-line react/no-array-index-key
          key={index}
          d={part.d}
          fill={part.fill}
          fillRule="evenodd"
          stroke={part.stroke}
          strokeWidth={part.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={part.opacity}
          transform={part.transform}
        />
      ))}
    </svg>
  );
}
