import { useGT } from "gt-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { liveHub } from "@t3tools/backplane/connection";
import { reason } from "@t3tools/backplane/rpc";

/** A masked box. The value goes to the hub's store of secrets, and is never a draft or a message. */
export function SecretForm({
  thread,
  name: asked,
  purpose,
  onSaved,
}: {
  readonly thread: string;
  /** The name an agent asked for, or the one a person typed; empty lets them type it here. */
  readonly name: string;
  readonly purpose: string;
  readonly onSaved: () => void;
}) {
  const gt = useGT();
  const [typed, setTyped] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const name = asked || typed.trim();
  const save = () => {
    const hub = liveHub();
    if (!hub || busy || !name || !value) return;
    setBusy(true);
    setProblem(null);
    void hub
      .call("secret.set", { name, value, purpose, thread })
      .then(onSaved, (error: unknown) => setProblem(reason(error)))
      .finally(() => setBusy(false));
  };
  return (
    // The composer around it is the form, so this one is not.
    <div
      className="flex flex-col gap-1.5 pt-1"
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        save();
      }}
    >
      <div className="flex items-center gap-2">
        {asked ? null : (
          <Input
            size="sm"
            className="max-w-44"
            autoComplete="off"
            aria-label={gt`Secret name`}
            placeholder={gt`Name`}
            value={typed}
            onChange={(event) => setTyped(event.currentTarget.value)}
          />
        )}
        <Input
          size="sm"
          type="password"
          autoComplete="off"
          aria-label={gt`Secret value`}
          placeholder={gt`Value`}
          value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
        />
        <Button size="sm" disabled={busy || !name || !value} onClick={save}>
          {gt`Save`}
        </Button>
      </div>
      {problem ? <p className="text-destructive text-xs">{problem}</p> : null}
    </div>
  );
}
