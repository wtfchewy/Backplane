import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function BackplaneMark(props: {
  readonly size: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  return (
    <Svg accessible={false} height={props.size} width={props.size} viewBox="17 10 201 201">
      <ThemedPath
        fillRule="evenodd"
        d="M130.5 32.698 91.687 44.827 91.5 44.677V44.886L52.854 56.963 52.5 56.677V57.073L28.5 64.573V169.239L66.849 157.255 73.398 162.542 21.5 178.761V59.427L156.5 17.239V53.665L149.5 48.014V26.761L130.519 32.692ZM213.5 179.677 207.707 175H209V109H205V172.815L181.5 153.845V117.327L137.5 81.809V47.323L213.5 108.673ZM98.5 59.323 174.5 120.673V191.677L168.707 187H170V121H166V184.815L142.5 165.845V129.327L98.5 93.809ZM59.5 71.323 135.5 132.673V203.677L129.707 199H131V133H127V196.815L59.5 142.327Z"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
      />
    </Svg>
  );
}
