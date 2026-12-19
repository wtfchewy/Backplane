import type { HubConnection } from "@t3tools/backplane/hub";
import { reason } from "@t3tools/backplane/rpc";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { SecretTextInput } from "../../../components/ui/SecretTextInput";

/** A masked box. The value goes to the hub's store of secrets, and is never a draft or a message. */
export function SecretForm(props: {
  readonly hub: HubConnection;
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
  const name = props.name || typed.trim();
  const save = () => {
    if (busy || !name || !value) return;
    setBusy(true);
    setProblem(null);
    void props.hub
      .call("secret.set", { name, value, purpose: props.purpose, thread: props.thread })
      .then(props.onSaved, (error: unknown) => setProblem(reason(error)))
      .finally(() => setBusy(false));
  };
  return (
    <View className="gap-2">
      {props.name ? null : (
        <SecretTextInput
          secret={false}
          accessibilityLabel={gt`Secret name`}
          placeholder={gt`Name`}
          editable={!busy}
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={save}
        />
      )}
      <SecretTextInput
        accessibilityLabel={gt`Secret value`}
        placeholder={gt`Value`}
        editable={!busy}
        value={value}
        onChangeText={setValue}
        onSubmitEditing={save}
      />
      {problem ? <Text className="text-sm text-danger-foreground">{problem}</Text> : null}
      <View className="flex-row justify-end">
        <Button
          label={gt`Save`}
          size="compact"
          tone="primary"
          loading={busy}
          disabled={!name || !value}
          onPress={save}
        />
      </View>
    </View>
  );
}
