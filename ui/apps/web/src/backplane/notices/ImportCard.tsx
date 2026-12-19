/** An older Backplane's work coming across, over the whole app: every word and button is the hub's. */
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import type { HubConnection, HubImportCard } from "@t3tools/backplane/hub";
import { useHubConnection } from "../settings/useHubSettings";
import { showRefusal } from "../threads/failed";

export function ImportCard() {
  const hub = useHubConnection();
  const [card, setCard] = useState<HubImportCard | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the import comes with the connection and changes by frames
  useEffect(() => {
    setCard(null);
    if (!hub) return;
    let heard = false;
    void hub.hello.then(
      ({ migrating }) => {
        if (!heard) setCard(migrating?.card ?? null);
      },
      () => undefined,
    );
    return hub.onNotice((frame) => {
      if (frame.t !== "migrating") return;
      heard = true;
      setCard(frame.card);
    });
  }, [hub]);
  return (
    <Dialog open={card !== null}>
      <DialogPopup showCloseButton={false} className="sm:max-w-lg">
        {hub && card ? <Card hub={hub} card={card} onAnswered={() => setCard(null)} /> : null}
      </DialogPopup>
    </Dialog>
  );
}

function Card({
  hub,
  card,
  onAnswered,
}: {
  readonly hub: HubConnection;
  readonly card: HubImportCard;
  readonly onAnswered: () => void;
}) {
  const gt = useGT();
  const [pressed, setPressed] = useState(false);
  const press = ({ action, value }: HubImportCard["buttons"][number]) => {
    setPressed(true);
    hub
      .call("onboard.act", { web: true, action, value })
      // A second import says so in its own frames, after this card is gone.
      .then(onAnswered, showRefusal(gt`That did not work`))
      .finally(() => setPressed(false));
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>{card.title}</DialogTitle>
        <DialogDescription>{card.body}</DialogDescription>
      </DialogHeader>
      <DialogPanel className="flex flex-col gap-3">
        {card.state === "running" && card.pct !== null ? (
          <div
            role="progressbar"
            aria-label={card.title}
            aria-valuenow={card.pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-1 w-full overflow-hidden rounded-full bg-input"
          >
            <div className="h-full bg-primary" style={{ width: `${card.pct}%` }} />
          </div>
        ) : null}
        <ul className="flex flex-col gap-1.5 text-muted-foreground text-sm">
          {card.lines.map((line) => (
            <li key={line} className="break-words">
              {line}
            </li>
          ))}
        </ul>
      </DialogPanel>
      {card.buttons.length === 0 ? null : (
        <DialogFooter>
          {card.buttons.toReversed().map((button) => (
            <Button
              key={button.value}
              variant={button.on ? "default" : "outline"}
              disabled={pressed}
              onClick={() => press(button)}
            >
              {button.label}
            </Button>
          ))}
        </DialogFooter>
      )}
    </>
  );
}
