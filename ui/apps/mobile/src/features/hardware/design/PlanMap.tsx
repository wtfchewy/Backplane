/** One copper layer of a routing plan over the board: what goes where. A press picks it. */
import type { PlanDrawing } from "@t3tools/backplane/hardware/plan";
import {
  planBusColor,
  planNormBounds,
  planPlacementColor,
  planRailColor,
} from "@t3tools/backplane/hardware/planModel";
import { View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";

const PAD_MM = 2;
const MOST_HEIGHT = 340;

type Points = ReadonlyArray<readonly [number, number]>;

const lineOf = (points: Points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join("");
const ringsOf = (rings: ReadonlyArray<Points>) =>
  rings.map((ring) => (ring.length > 1 ? `${lineOf(ring)}Z` : "")).join("");

export function PlanMap(props: {
  readonly label: string;
  readonly drawing: PlanDrawing;
  readonly layer: string;
  readonly selected: string;
  readonly onSelect: (id: string) => void;
}) {
  const { themeVariables } = useAppearancePreferences();
  const { drawing, layer, selected, onSelect } = props;
  const { board } = drawing;
  const [x0, y0, x1, y1] = planNormBounds(board.bbox) ?? [0, 0, 100, 70];
  const width = x1 - x0 + 2 * PAD_MM;
  const height = y1 - y0 + 2 * PAD_MM;
  const ink = themeVariables["--color-foreground"];
  const muted = themeVariables["--color-foreground-muted"];
  const hair = width / 400;
  const strong = (id: string) => id === selected || selected === "";
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={props.label}
      style={{ width: "100%", aspectRatio: width / height, maxHeight: MOST_HEIGHT }}
    >
      <Svg width="100%" height="100%" viewBox={`${x0 - PAD_MM} ${y0 - PAD_MM} ${width} ${height}`}>
        <Path
          d={board.parts.map(({ b }) => `M${b[0]} ${b[1]}H${b[2]}V${b[3]}H${b[0]}Z`).join("")}
          fill={muted}
          fillOpacity={0.12}
          stroke={muted}
          strokeOpacity={0.4}
          strokeWidth={hair}
        />
        {drawing.regions
          .filter((region) => region.layer === layer)
          .map((region) => {
            const color = planRailColor(region.rail || region.net || region.id, region.color ?? "");
            return (
              <Path
                key={region.id}
                d={ringsOf([region.outline ?? [], ...(region.holes ?? [])])}
                fillRule="evenodd"
                fill={color}
                fillOpacity={strong(region.id) ? 0.35 : 0.12}
                stroke={color}
                strokeWidth={hair * 1.5}
                onPress={() => onSelect(region.id)}
              />
            );
          })}
        {drawing.placements.map((placement) => {
          const box = planNormBounds(placement.bounds);
          if (!box) return null;
          const color = planPlacementColor(placement.name || placement.id, placement.color ?? "");
          return (
            <Rect
              key={placement.id}
              x={box[0]}
              y={box[1]}
              width={box[2] - box[0]}
              height={box[3] - box[1]}
              fill={color}
              fillOpacity={placement.id === selected ? 0.25 : 0.05}
              stroke={color}
              strokeWidth={hair * (placement.id === selected ? 3 : 1.5)}
              strokeDasharray={[hair * 6, hair * 4]}
              onPress={() => onSelect(placement.id)}
            />
          );
        })}
        {drawing.bands
          .filter((band) => band.layer === layer)
          .map((band) => (
            <Path
              key={band.id}
              d={lineOf(band.path ?? [])}
              fill="none"
              stroke={planBusColor(band.name || band.id, band.color ?? "")}
              strokeOpacity={strong(band.id) ? 0.85 : 0.3}
              strokeWidth={Math.max(band.width ?? 1.5, hair * 4)}
              strokeLinecap="round"
              strokeLinejoin="round"
              onPress={() => onSelect(band.id)}
            />
          ))}
        <Path d={ringsOf(board.outline)} fill="none" stroke={ink} strokeWidth={hair * 2} />
      </Svg>
    </View>
  );
}
