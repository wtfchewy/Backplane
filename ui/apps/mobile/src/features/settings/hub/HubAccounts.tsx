/** The agent accounts a hub signs in. The hub runs each sign-in and keeps the credential. */
import {
  isAddedTo,
  safeSignInUrl,
  type AccountRow,
  type AccountsPage,
  type AccountView,
} from "@t3tools/backplane/accounts";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import * as Dialog from "../../../components/ui/Dialog";
import { ListRowLayout } from "../../../components/ui/ListRowLayout";
import { Notice } from "../../../components/ui/Notice";
import { SecretTextInput } from "../../../components/ui/SecretTextInput";
import { cn } from "../../../lib/cn";
import { tryCopyTextWithHaptic } from "../../../lib/copyTextWithHaptic";
import { tryOpenExternalUrl } from "../../../lib/openExternalUrl";
import { SettingsSection } from "../components/SettingsSection";
import { useHub } from "./useHub";

/** How often an account is read again while its sign-in waits for the person. */
const POLL_MS = 2_000;

type AccountAnswer = Partial<AccountsPage> & { readonly account?: AccountView };

const TONE: Readonly<Record<string, string>> = {
  ok: "text-emerald-500",
  warn: "text-warning-foreground",
  bad: "text-danger-foreground",
};

const reasonOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** What one account needs next: its sign-in's link, code or box, and what else can be done to it. */
function AccountDetails(props: {
  readonly account: AccountView;
  readonly busy: boolean;
  readonly act: (action: string, extra?: Record<string, string>) => void;
}) {
  const gt = useGT();
  const [code, setCode] = useState("");
  const { account, busy, act } = props;
  const signin = account.signin;
  const url = safeSignInUrl(signin?.url);
  const going = signin?.busy === true && signin.done !== true;
  const send = () => {
    if (!code.trim() || /[\r\n]/.test(code.trim())) return;
    act("code", { code: code.trim() });
    setCode("");
  };
  const confirm = (action: { readonly label: string; readonly action: string }) =>
    Dialog.alert(gt`${{ action: action.label }}?`, undefined, [
      { text: gt`Cancel`, style: "cancel" },
      { text: action.label, style: "destructive", onPress: () => act(action.action) },
    ]);
  return (
    <View className="gap-3 px-4 pb-4">
      {[account.message, ...(account.limits ?? []), signin?.text].filter(Boolean).map((line) => (
        <Text key={line} textRole="footnote" className="text-foreground-muted">
          {line}
        </Text>
      ))}
      {going && signin?.code ? (
        <Text selectable className="font-mono text-2xl text-foreground">
          {signin.code}
        </Text>
      ) : null}
      {signin?.error ? (
        <Text selectable textRole="footnote" className="text-danger-foreground">
          {signin.error}
        </Text>
      ) : null}
      {going && url ? (
        <View className="flex-row flex-wrap gap-2">
          <Button
            size="compact"
            tone="primary"
            label={signin?.code ? gt`Copy code and open` : gt`Open sign-in page`}
            onPress={() => {
              if (signin?.code) void tryCopyTextWithHaptic(signin.code);
              void tryOpenExternalUrl(url, "provider-auth");
            }}
          />
          <Button
            size="compact"
            label={gt`Copy link`}
            onPress={() => void tryCopyTextWithHaptic(url)}
          />
        </View>
      ) : null}
      {going && signin?.paste && !signin.code ? (
        <View className="gap-2">
          <SecretTextInput
            accessibilityLabel={gt`Sign-in code`}
            placeholder={
              account.provider === "google"
                ? gt`The address the browser ended on`
                : gt`The code the page shows`
            }
            value={code}
            editable={!busy}
            onChangeText={setCode}
            onSubmitEditing={send}
          />
          <Button
            size="compact"
            tone="primary"
            label={gt`Send`}
            disabled={busy || !code.trim()}
            onPress={send}
          />
        </View>
      ) : null}
      {account.actions?.length ? (
        <View className="flex-row flex-wrap gap-2">
          {account.actions.map((action) => (
            <Button
              key={action.action}
              size="compact"
              tone={action.danger ? "danger" : "secondary"}
              label={action.label}
              disabled={busy}
              onPress={() => (action.danger ? confirm(action) : act(action.action))}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const accountDetail = (account: AccountRow) =>
  [account.email !== account.label ? account.email : "", account.hold || account.limits]
    .filter(Boolean)
    .join(" · ") || undefined;

export function HubAccounts(props: {
  readonly environmentId: EnvironmentId;
  /** The account to open, from an alert about its sign-in. */
  readonly account?: string | undefined;
}) {
  const gt = useGT();
  const hub = useHub(props.environmentId);
  const [page, setPage] = useState<AccountsPage | null>(null);
  const [view, setView] = useState<AccountView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (hub) setPage(await hub.call<AccountsPage>("accounts.page"));
  }, [hub]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError(reasonOf(cause));
    }
    setBusy(false);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the accounts from the hub on each connection
  useEffect(() => {
    load().catch((cause: unknown) => setError(reasonOf(cause)));
  }, [load]);

  const asked = props.account;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the account an alert is about once the hub answers
  useEffect(() => {
    if (!hub || !asked) return;
    hub.call<AccountAnswer>("account.view", { profile: asked }).then(
      (answer) => setView(answer.account ?? null),
      (cause: unknown) => setError(reasonOf(cause)),
    );
  }, [asked, hub]);

  const waiting = view?.signin?.busy === true;
  const openId = view?.id;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a sign-in finishes on the provider's page, and the hub pushes nothing about it
  useEffect(() => {
    if (!hub || !waiting || !openId) return;
    const timer = setInterval(() => {
      hub.call<AccountAnswer>("account.view", { profile: openId }).then(
        (answer) => {
          const next = answer.account ?? null;
          setView(next);
          if (next?.signin?.busy !== true) void load();
        },
        // A new account has another id once it is signed in; the list says the rest.
        () => {
          setView(null);
          void load();
        },
      );
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [hub, waiting, openId, load]);

  const act = (params: Record<string, string>) =>
    run(async () => {
      const answer = await hub!.call<AccountAnswer>("account.act", params);
      setView(answer.account ?? null);
      await load();
    });

  const details = (account: AccountView) => (
    <AccountDetails
      account={account}
      busy={busy}
      act={(action, extra) =>
        void act({ profile: account.id, provider: account.provider, action, ...extra })
      }
    />
  );

  const row = (account: AccountRow, index: number) => {
    const isOpen = view?.id === account.id && account.id !== "";
    const manageable = account.open !== false && account.id !== "";
    const connected = account.state === "connected";
    return (
      <View
        key={account.id || `own:${account.provider}`}
        className={index > 0 ? "border-t border-border-subtle" : undefined}
      >
        <ListRowLayout
          label={account.label || account.email || account.provider}
          description={accountDetail(account)}
          meta={
            account.line ? (
              <Text
                textRole="footnote"
                className={cn(TONE[account.tone ?? ""] ?? "text-foreground-muted")}
              >
                {account.line}
              </Text>
            ) : null
          }
          accessory={
            manageable ? (
              <Button
                size="compact"
                tone={connected || isOpen ? "secondary" : "primary"}
                label={isOpen ? gt`Close` : connected ? gt`Manage` : gt`Sign in`}
                disabled={busy}
                onPress={() =>
                  isOpen
                    ? setView(null)
                    : void run(async () => {
                        const answer = await hub!.call<AccountAnswer>("account.view", {
                          profile: account.id,
                        });
                        setView(answer.account ?? null);
                      })
                }
              />
            ) : undefined
          }
        />
        {isOpen && view ? details(view) : null}
      </View>
    );
  };

  const known = new Set(
    page?.providers.flatMap((group) => group.accounts.map((account) => account.id)),
  );
  return (
    <>
      {error ? <Notice tone="danger" message={error} onDismiss={() => setError(null)} /> : null}
      {page?.own.length ? (
        <SettingsSection title={gt`On this computer`} footer={page.note}>
          {page.own.map(row)}
        </SettingsSection>
      ) : null}
      {(page?.providers ?? []).map((group) => {
        if (!group.add && !group.note && group.accounts.length === 0) return null;
        const added = view && !known.has(view.id) && isAddedTo(group.provider, view) ? view : null;
        return (
          <SettingsSection key={group.provider} title={group.title} footer={group.note}>
            {group.accounts.map(row)}
            {added ? (
              <View className="pt-4">{details(added)}</View>
            ) : group.add ? (
              <View
                className={cn("p-4", group.accounts.length > 0 && "border-t border-border-subtle")}
              >
                <Button
                  size="compact"
                  icon="plus"
                  label={group.add}
                  disabled={busy}
                  onPress={() => void act({ provider: group.provider, action: "add" })}
                />
              </View>
            ) : null}
          </SettingsSection>
        );
      })}
    </>
  );
}
