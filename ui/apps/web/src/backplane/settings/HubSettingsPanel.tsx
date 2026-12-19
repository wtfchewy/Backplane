/** One of the hub's settings pages, with this app's own answers to what only a page can do. */
import { useLocation, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useState, type ReactNode } from "react";

import { SettingsPageContainer } from "~/components/settings/settingsLayout";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Spinner } from "~/components/ui/spinner";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { playNotificationSound, unlockNotificationAudio } from "~/threadNotifications";

import { useOpenHubLink } from "../links";
import { openOnboarding } from "../onboarding/state";
import { ALWAYS_ON_SETTING, alwaysOnListener } from "../voice/alwaysOn";
import { AdvancedToggle, HubRowActionsProvider, HubSectionView } from "./HubRows";
import {
  hubRowId,
  layoutOf,
  openableUrl,
  type HubButton,
  type HubRow,
} from "@t3tools/backplane/settingsRows";
import { hubSettingsPath } from "./paths";
import { useHubSettings } from "./useHubSettings";

export function HubSettingsPanel(props: {
  readonly page: string;
  /** Drawn above the hub's rows, such as the accounts a page manages. */
  readonly before?: ReactNode;
  /** Drawn below them. */
  readonly after?: ReactNode;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const openHubLink = useOpenHubLink(usePrimaryEnvironmentId(), null);
  const hash = useLocation({ select: (location) => location.hash.replace(/^#/, "") });
  const settings = useHubSettings(props.page);
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const [advanced, setAdvanced] = useState(false);

  const press = async (button: HubButton, row: HubRow) => {
    const { action, value } = button;
    if (action === "open-url") {
      const url = openableUrl(value);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    if (action === "link-open") return openHubLink(value);
    if (action === "copy") return void writeTextToClipboard(value);
    if (action === "settings-page") {
      return void navigate({ to: hubSettingsPath(value), hash: "", replace: true });
    }
    if (action === "notify-sound-test") {
      unlockNotificationAudio();
      return void playNotificationSound("completion", () => true);
    }
    if (action.startsWith("ob-")) {
      if (await openOnboarding({ action, value })) void navigate({ to: "/", replace: true });
      return;
    }
    const fields = row.fields ?? [];
    const vault = fields.find((field) => field.vault);
    const open = Object.fromEntries(Object.entries(typed).filter(([name]) => name !== vault?.name));
    const done = await settings.press({
      action,
      value,
      typed: open,
      ...(action === "secret-save"
        ? {
            secret: (vault && typed[vault.name]) ?? "",
            name: typed["kname"] ?? typed["sname"] ?? "",
          }
        : {}),
    });
    if (action === "setting" && value.startsWith(ALWAYS_ON_SETTING)) {
      alwaysOnListener()?.settingChanged();
    }
    // What was saved is now the hub's to say; what was refused stays in its box.
    if (done) {
      const saved = new Set(fields.map((field) => field.name));
      setTyped((current) =>
        Object.fromEntries(Object.entries(current).filter(([name]) => !saved.has(name))),
      );
    }
  };

  const layout = settings.page ? layoutOf(settings.page) : null;
  // A search may land on a row that is folded away.
  const landsInAdvanced =
    layout?.advanced.some((section) =>
      section.rows.some((row) => hubRowId(props.page, row.label ?? "") === hash),
    ) ?? false;
  const advancedOpen = advanced || landsInAdvanced;
  if (landsInAdvanced && !advanced) setAdvanced(true);

  return (
    <SettingsPageContainer>
      {settings.error ? (
        <Alert variant="error">
          <AlertDescription>{settings.error}</AlertDescription>
        </Alert>
      ) : null}
      {props.before}
      {layout ? (
        <HubRowActionsProvider
          value={{
            page: props.page,
            pending: settings.pending,
            typed,
            type: (name, text) => setTyped((current) => ({ ...current, [name]: text })),
            press: (button, row) => void press(button, row),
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
            <>
              <AdvancedToggle open={advancedOpen} onOpenChange={setAdvanced} />
              {advancedOpen
                ? layout.advanced.map((section) => (
                    <HubSectionView
                      key={section.key}
                      section={section}
                      hideTitle={section.title === settings.page?.title}
                    />
                  ))
                : null}
            </>
          ) : null}
        </HubRowActionsProvider>
      ) : settings.error ? null : (
        <p role="status" className="flex items-center gap-2 px-4 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          {settings.connected ? <T>Loading settings…</T> : gt`Waiting for the hub…`}
        </p>
      )}
      {layout ? props.after : null}
    </SettingsPageContainer>
  );
}
