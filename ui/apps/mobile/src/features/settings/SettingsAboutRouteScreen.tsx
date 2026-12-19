import * as Application from "expo-application";
import { useGT } from "gt-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";

const SOURCE_URL = "https://github.com/BackplaneWorks/Backplane";

export function SettingsAboutRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const { nativeApplicationVersion: version, nativeBuildVersion: build } = Application;

  return (
    <SettingsScreen title={gt`About`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <SettingsSection title="Backplane">
          <ListRowLayout
            icon="info.circle"
            label={gt`Version`}
            detail={[version, build ? `(${build})` : ""].filter(Boolean).join(" ")}
          />
          <SettingsRow
            icon="internaldrive"
            label={gt`Storage on this device`}
            target="SettingsClientStorage"
          />
          <SettingsRow
            icon="doc.on.doc"
            label={gt`Open source licenses`}
            target="SettingsOpenSourceLicenses"
          />
          <SettingsRow
            icon="chevron.left.forwardslash.chevron.right"
            label={gt`Source code`}
            onPress={() => void tryOpenExternalUrl(SOURCE_URL, "external-link")}
          />
        </SettingsSection>
      </ScrollView>
    </SettingsScreen>
  );
}
