import type { StaticScreenProps } from "@react-navigation/native";
import { useNavigation } from "@react-navigation/native";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { useSavedEnvironmentLabels } from "../../state/use-remote-environment-registry";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { HubAccounts } from "./hub/HubAccounts";
import { HubGrants } from "./hub/HubGrants";
import { HubPageContent } from "./hub/HubPageContent";
import { useOfferedOptions } from "./hub/optionPicker";
import { useHubSettingsMenu } from "./hub/useHub";

export function SettingsHubPageRouteScreen({
  route,
}: StaticScreenProps<{
  readonly environmentId: EnvironmentId;
  readonly page: string;
  readonly account?: string;
}>) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const { environmentId, page, account } = route.params;
  const hubName = useSavedEnvironmentLabels().get(environmentId);
  const title = useHubSettingsMenu(environmentId).find((entry) => entry.id === page)?.title;
  return (
    <SettingsScreen title={title ?? hubName ?? gt`Hub`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <HubPageContent
          key={`${environmentId}:${page}`}
          environmentId={environmentId}
          page={page}
          before={
            page === "accounts" ? (
              <HubAccounts environmentId={environmentId} account={account} />
            ) : undefined
          }
          after={page === "agents" ? <HubGrants environmentId={environmentId} /> : undefined}
        />
      </ScrollView>
    </SettingsScreen>
  );
}

const SHOWN_OPTIONS = 80;

/** One of a long list, such as a time zone. */
export function SettingsHubOptionRouteScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const offered = useOfferedOptions();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const found = (offered?.options ?? [])
    .filter((option) => option.label.toLowerCase().includes(needle))
    .slice(0, SHOWN_OPTIONS);
  return (
    <SettingsScreen
      title={offered?.title ?? ""}
      search={{ value: query, onChangeText: setQuery, placeholder: offered?.placeholder ?? "" }}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerClassName="px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <SettingsSection>
          {found.map((option, index) => (
            <ListChoiceRow
              key={option.value}
              label={option.label}
              selected={option.value === offered?.current}
              separated={index > 0}
              onPress={() => {
                if (option.value !== offered?.current) offered?.choose(option.value);
                navigation.goBack();
              }}
            />
          ))}
        </SettingsSection>
      </ScrollView>
    </SettingsScreen>
  );
}
