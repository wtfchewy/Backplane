import { useGT } from "gt-react-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { SymbolView, type AppSymbolName } from "../../../components/ui/AppSymbol";
import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { GlassSurface } from "../../../components/ui/GlassSurface";

export interface CardButton {
  readonly label: string;
  readonly primary?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}

/** Something the thread waits for or holds, over the composer. */
export function ComposerCard(props: {
  readonly icon: AppSymbolName;
  readonly title: string;
  readonly description?: string;
  readonly buttons?: ReadonlyArray<CardButton>;
  readonly onDismiss?: () => void;
  readonly children?: ReactNode;
}) {
  const gt = useGT();
  return (
    <View className="shrink-0 px-4 pb-3">
      <GlassSurface className="gap-3 p-4" style={{ borderRadius: 20 }}>
        <View className="flex-row items-start gap-3">
          <View className="pt-0.5">
            <SymbolView name={props.icon} size={16} tintColorClassName="accent-icon-muted" />
          </View>
          <View className="min-w-0 flex-1 gap-1">
            <Text className="font-t3-medium text-sm text-foreground">{props.title}</Text>
            {props.description ? (
              <Text className="text-sm text-foreground-muted">{props.description}</Text>
            ) : null}
          </View>
          {props.onDismiss ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Dismiss`}
              hitSlop={10}
              className="min-h-6 min-w-6 items-center justify-center active:opacity-60"
              onPress={props.onDismiss}
            >
              <SymbolView name="xmark" size={14} tintColorClassName="accent-icon-muted" />
            </Pressable>
          ) : null}
        </View>
        {props.children}
        {props.buttons?.length ? (
          <View className="flex-row flex-wrap justify-end gap-2">
            {props.buttons.map((button) => (
              <Button
                key={button.label}
                label={button.label}
                size="compact"
                tone={button.primary ? "primary" : "secondary"}
                disabled={button.disabled}
                onPress={button.onPress}
              />
            ))}
          </View>
        ) : null}
      </GlassSurface>
    </View>
  );
}
