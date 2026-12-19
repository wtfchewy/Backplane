/** Over the composer after a dictation: what was corrected, and a word the hub is unsure of. */
import type { EnvironmentId } from "@t3tools/contracts";
import { liveHub } from "@t3tools/backplane/connection";
import {
  dictationView,
  pressDictation,
  watchDictationViews,
  type DictationButton,
} from "@t3tools/backplane/voice/dictationView";
import { useGT } from "gt-react-native";
import { useState, useSyncExternalStore } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Chip } from "../../components/ui/Chip";
import { showRefusal } from "../threads/hub/refused";

export function useDictationView(thread: string) {
  return useSyncExternalStore(watchDictationViews, () => dictationView(thread));
}

export function DictationChips(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
  readonly readText: () => string;
  readonly onText: (text: string) => void;
}) {
  const gt = useGT();
  const view = useDictationView(props.thread);
  const [typed, setTyped] = useState<string | null>(null);
  if (!view) return null;
  const field = view.ask?.field;
  const press = async (button: DictationButton) => {
    const hub = liveHub(props.environmentId);
    if (!hub) return;
    const word = typed ?? field?.value ?? "";
    try {
      await pressDictation({
        hub,
        draft: props.thread,
        button,
        typed: word,
        text: props.readText(),
        onText: props.onText,
      });
      setTyped(null);
    } catch (error) {
      showRefusal(gt`The word did not change`)(error);
    }
  };
  const chip = (button: DictationButton) => (
    <Chip
      key={`${button.action}:${button.value}`}
      label={button.label}
      selected={button.primary === true}
      {...(button.tip ? { accessibilityLabel: button.tip } : {})}
      onPress={() => void press(button)}
    />
  );
  return (
    <View className="min-w-0 gap-2 rounded-3xl border border-border bg-card px-3 py-2.5">
      {view.ask ? <Text className="px-1 text-sm">{view.ask.text}</Text> : null}
      {field ? (
        <AppTextInput
          accessibilityLabel={field.hint}
          placeholder={field.hint}
          value={typed ?? field.value}
          onChangeText={setTyped}
          autoCorrect={false}
        />
      ) : null}
      <View className="flex-row flex-wrap items-center gap-1.5">
        {view.ask?.buttons.map(chip)}
        {view.fixes.map(chip)}
      </View>
    </View>
  );
}
