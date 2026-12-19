/** One of a hub's settings pages, with this app's own answers to what only a phone can do. */
import {
  layoutOf,
  openableUrl,
  type HubButton,
  type HubRow,
} from "@t3tools/backplane/settingsRows";
import { useNavigation } from "@react-navigation/native";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState, type ReactNode } from "react";

import { AppActivityIndicator } from "../../../components/ui/AppActivityIndicator";
import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import * as Dialog from "../../../components/ui/Dialog";
import { Notice } from "../../../components/ui/Notice";
import { tryCopyTextWithHaptic } from "../../../lib/copyTextWithHaptic";
import { tryOpenExternalUrl } from "../../../lib/openExternalUrl";
import { hubPageId } from "./hubPages";
import { HubRowActionsProvider, HubSectionView } from "./HubRows";
import { offerOptions } from "./optionPicker";
import { useHubSettings } from "./useHub";

/** Steps of the desktop's setup and sounds its speakers play: nothing for them to do on a phone. */
const COMPUTER_ONLY = (button: HubButton) =>
  button.action.startsWith("ob-") ||
  button.action === "notify-sound-test" ||
  button.action === "link-open";

const onPhone = (row: HubRow): HubRow =>
  row.buttons?.some(COMPUTER_ONLY)
    ? { ...row, buttons: row.buttons.filter((button) => !COMPUTER_ONLY(button)) }
    : row;

export function HubPageContent(props: {
  readonly environmentId: EnvironmentId;
  readonly page: string;
  readonly before?: ReactNode;
  readonly after?: ReactNode;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, page } = props;
  const settings = useHubSettings(environmentId, page);
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const [advanced, setAdvanced] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);

  const press = async (button: HubButton, row: HubRow) => {
    const { action, value } = button;
    if (action === "open-url") {
      const url = openableUrl(value);
      if (url) void tryOpenExternalUrl(url, "external-link");
      return;
    }
    if (action === "copy") return void tryCopyTextWithHaptic(value);
    if (action === "settings-page") {
      return void navigation.navigate("SettingsHubPage", { environmentId, page: hubPageId(value) });
    }
    setDismissed(null);
    const fields = row.fields ?? [];
    const vault = fields.find((field) => field.vault);
    const done = await settings.press({
      action,
      value,
      typed: Object.fromEntries(Object.entries(typed).filter(([name]) => name !== vault?.name)),
      ...(action === "secret-save"
        ? {
            secret: (vault && typed[vault.name]) ?? "",
            name: typed["kname"] ?? typed["sname"] ?? "",
          }
        : {}),
    });
    // What was saved is now the hub's to say; what was refused stays in its box.
    if (done) {
      const saved = new Set(fields.map((field) => field.name));
      setTyped((current) =>
        Object.fromEntries(Object.entries(current).filter(([name]) => !saved.has(name))),
      );
    }
  };

  const layout = settings.page
    ? layoutOf({ ...settings.page, rows: settings.page.rows.map(onPhone) })
    : null;
  return (
    <>
      {settings.error && settings.error !== dismissed ? (
        <Notice
          tone="danger"
          message={settings.error}
          onDismiss={() => setDismissed(settings.error)}
        />
      ) : null}
      {props.before}
      {layout ? (
        <HubRowActionsProvider
          value={{
            pending: settings.pending,
            typed,
            type: (name, text) => setTyped((current) => ({ ...current, [name]: text })),
            press: (button, row) => {
              if (/^(remove|delete|revoke|forget)\b/i.test(button.label)) {
                Dialog.alert(gt`${{ action: button.label }}?`, row.label, [
                  { text: gt`Cancel`, style: "cancel" },
                  {
                    text: button.label,
                    style: "destructive",
                    onPress: () => void press(button, row),
                  },
                ]);
              } else void press(button, row);
            },
            pick: (row) => {
              const select = row.select!;
              offerOptions({
                title: row.label ?? "",
                placeholder: select.placeholder ?? gt`Search…`,
                current: select.current,
                options: select.options,
                choose: (value) => void press({ label: "", action: select.action, value }, row),
              });
              navigation.navigate("SettingsHubOption");
            },
          }}
        >
          {layout.sections.map((section, index) => (
            <HubSectionView
              key={section.key}
              section={section}
              hideTitle={index === 0 && section.title === settings.page?.title}
            />
          ))}
          {layout.advanced.length > 0 ? (
            <Button
              size="compact"
              tone="text"
              icon={advanced ? "chevron.up" : "chevron.down"}
              label={gt`Advanced`}
              onPress={() => setAdvanced(!advanced)}
            />
          ) : null}
          {advanced
            ? layout.advanced.map((section) => (
                <HubSectionView
                  key={section.key}
                  section={section}
                  hideTitle={section.title === settings.page?.title}
                />
              ))
            : null}
        </HubRowActionsProvider>
      ) : settings.error ? null : settings.connected ? (
        <AppActivityIndicator />
      ) : (
        <Text className="px-2 text-foreground-muted">
          {gt`This hub is not connected. Its settings show when it is.`}
        </Text>
      )}
      {layout ? props.after : null}
    </>
  );
}
