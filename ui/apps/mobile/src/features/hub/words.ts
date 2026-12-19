/** The phone's words for where an assistant is and how linked machines are. `here` is the hub asked. */
import type { HubFleet, HubPresence } from "@t3tools/backplane/hub";
import { lineValues } from "@t3tools/backplane/lines";
import type { useGT } from "gt-react-native";

type GT = ReturnType<typeof useGT>;

/** Null for a state this version has no words for, and for an assistant that is simply there. */
export function presenceWords(
  presence: HubPresence,
  here: string,
  locale: string,
  gt: GT,
): string | null {
  const { get, has } = lineValues(locale, presence.args);
  const key = presence.label_key.replace(/^presence\./, "");
  const [bot, home, to, pct] = [get("bot"), get("home"), get("to"), get("pct")];
  if (key.startsWith("move.failed.")) {
    return failedWords(key.slice("move.failed.".length), bot, to, get("provider"), here, gt);
  }
  if (key === "restarting") return gt`${{ home }} is restarting. ${{ bot }} will be back shortly.`;
  if (key === "moving.undoing") {
    return gt`The move to ${{ to }} did not finish. Putting ${{ bot }} back on ${{ home }}.`;
  }
  if (key.startsWith("moving")) {
    if (!has("to")) {
      return has("pct") ? gt`Moving ${{ bot }} (${{ pct }}%)` : gt`Moving ${{ bot }}…`;
    }
    return has("pct")
      ? gt`Moving ${{ bot }} to ${{ to }} (${{ pct }}%)`
      : gt`Moving ${{ bot }} to ${{ to }}…`;
  }
  if (key.startsWith("asleep") || key.startsWith("unreachable")) {
    const gone = has("time")
      ? gt`${{ bot }} cannot be reached. ${{ home }} has not answered since ${{ time: get("time") }}.`
      : gt`${{ bot }} cannot be reached. ${{ home }} does not answer.`;
    return has("n") ? `${gone} ${gt`Waiting to be sent: ${{ n: get("n") }}.`}` : gone;
  }
  return null;
}

function failedWords(
  why: string,
  bot: string,
  to: string,
  provider: string,
  here: string,
  gt: GT,
): string {
  switch (why) {
    case "target.away":
      return gt`${{ bot }} did not move: ${{ to }} does not answer. Check that it is on and connected, then try again.`;
    case "target.probation":
      return gt`${{ bot }} did not move: ${{ to }} has just been updated and is still being checked. Try again in a few minutes.`;
    case "log.too.old":
    case "capabilities.missing":
      return gt`${{ bot }} did not move: ${{ to }} runs an older version of Backplane. Update it, then try again.`;
    case "proto.incompatible":
      return gt`${{ bot }} did not move: ${{ to }} needs a newer version of Backplane. Update it, then try again.`;
    case "disk.full":
      return gt`${{ bot }} did not move: ${{ to }} is short of disk space.`;
    case "low.memory":
      return gt`${{ bot }} did not move: ${{ to }} is short of memory.`;
    case "provider.missing":
      return gt`${{ bot }} did not move: ${{ provider }} is not signed in on ${{ to }}.`;
    case "already.moving":
      return gt`${{ bot }} did not move: another move is still running.`;
    case "unsafe.path":
      return gt`${{ bot }} did not move: one of its files could not be copied safely. Nothing was changed.`;
    case "restarted.during.move":
      return gt`${{ bot }} did not move: ${{ here }} restarted during the move. Nothing was lost.`;
    case "transfer.failed":
      return gt`${{ bot }} did not move: the copy to ${{ to }} did not finish. Nothing was lost.`;
    case "not.paired":
      return gt`${{ bot }} did not move: ${{ to }} is not securely linked to ${{ here }}. Pair them again in Settings, Machines.`;
    case "enterprise.sync.failed":
      return gt`${{ bot }} did not move: your Enterprise session could not be sent to ${{ to }}.`;
    case "callback.unreachable":
      return gt`${{ bot }} did not move: ${{ to }} could not reach ${{ here }} back.`;
    default:
      return gt`${{ bot }} did not move.`;
  }
}

/** Null when every machine is on one version, and for a line without the values it needs. */
export function fleetWords(fleet: HubFleet, here: string, locale: string, gt: GT): string | null {
  if (fleet.calm === true) return null;
  const { get, has } = lineValues(locale, fleet.args);
  const [machine, version, own, until] = [
    get("machine"),
    get("version"),
    get("this"),
    get("until"),
  ];
  switch (fleet.label_key) {
    case "fleet.rolling":
      return has("current", "total", "version", "next")
        ? gt`${{ current: get("current") }} of ${{ total: get("total") }} machines are on ${{ version }}. ${{ next: get("next") }} is older.`
        : null;
    case "fleet.draining":
      return machine ? gt`${{ machine }} is restarting` : null;
    case "fleet.away.behind":
      return has("machine", "version")
        ? gt`${{ machine }} is off and still on ${{ version }}`
        : null;
    case "fleet.probation":
      return until ? gt`Checking the update of ${{ here }} until ${{ until }}` : null;
    case "fleet.soak":
      return until ? gt`The update goes on after ${{ until }}` : null;
    case "fleet.standby.lagging":
      return machine ? gt`The update waits for ${{ machine }}` : null;
    case "fleet.refused.log.too.new":
      return has("this", "min")
        ? gt`${{ here }} cannot go back to ${{ own }}. It needs ${{ min: get("min") }} or newer.`
        : null;
    case "fleet.refused.log.too.new.generic":
      return own ? gt`${{ here }} cannot go back to ${{ own }}` : null;
    case "fleet.local.behind":
      return has("this", "version") ? gt`${{ here }} is still on ${{ own }}` : null;
    default:
      return null;
  }
}
