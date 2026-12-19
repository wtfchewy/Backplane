import { catOf, type CatMood, type CatPart } from "@t3tools/backplane/cat";
import type { EnvironmentId } from "@t3tools/contracts";
import { useEffect, useState } from "react";
import { Path, Svg } from "react-native-svg";

import { useHub } from "../settings/hub/useHub";

/** A bot's cat at rest. Its place is kept while the drawing loads. */
export function CatAvatar(props: {
  readonly environmentId: EnvironmentId;
  readonly look: number;
  readonly color: string;
  readonly mood?: CatMood;
  readonly size?: number;
}) {
  const { look, color, mood = "idle", size = 24 } = props;
  const hub = useHub(props.environmentId);
  const [parts, setParts] = useState<ReadonlyArray<CatPart>>([]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the hub for the drawing of this cat
  useEffect(() => {
    if (!hub) return;
    let current = true;
    void catOf(hub, look, color, mood).then(
      (next) => {
        if (current) setParts(next);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [hub, look, color, mood]);
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      {parts.map((part, index) => (
        <Path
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
    </Svg>
  );
}
