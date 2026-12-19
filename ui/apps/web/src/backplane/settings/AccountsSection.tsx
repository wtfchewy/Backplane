import { useGT } from "gt-react";
import { useCallback, useEffect, useState } from "react";

import { SettingsRow, SettingsSection } from "~/components/settings/settingsLayout";
import { SecretInput } from "~/components/settings/SecretInput";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import {
  isAddedTo,
  safeSignInUrl,
  type AccountRow,
  type AccountsPage,
  type AccountView,
} from "@t3tools/backplane/accounts";
import { useHubConnection } from "./useHubSettings";

/** How often an account is read again while its sign-in waits for the person. */
const POLL_MS = 2_000;

const badgeVariant = (tone: AccountRow["tone"]) =>
  tone === "ok" ? "success" : tone === "warn" ? "warning" : tone === "bad" ? "error" : "secondary";

export type AccountAnswer = Partial<AccountsPage> & { readonly account?: AccountView };

/** What one account needs next: its sign-in's link, code or box, and what else can be done to it. */
export function AccountDetails(props: {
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
  return (
    <div className="flex flex-col gap-3 pt-2 pb-3 text-xs text-muted-foreground">
      {account.message ? <p>{account.message}</p> : null}
      {(account.limits ?? []).map((limit) => (
        <p key={limit}>{limit}</p>
      ))}
      {signin ? (
        <div className="flex flex-col items-start gap-2">
          {signin.text ? <p className="text-foreground">{signin.text}</p> : null}
          {going && signin.code ? (
            <code className="rounded-md border bg-background px-2 py-1 font-mono text-lg text-foreground">
              {signin.code}
            </code>
          ) : null}
          {signin.error ? <p className="text-destructive-foreground">{signin.error}</p> : null}
          {going && url ? (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  if (signin.code) void writeTextToClipboard(signin.code);
                  window.open(url, "_blank", "noopener,noreferrer");
                }}
              >
                {signin.code ? gt`Copy code and open` : gt`Open sign-in page`}
              </Button>
              <Button size="sm" variant="outline" onClick={() => void writeTextToClipboard(url)}>
                {gt`Copy link`}
              </Button>
            </div>
          ) : null}
          {going && signin.paste && !signin.code ? (
            <form
              className="flex w-full max-w-md items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                send();
              }}
            >
              <SecretInput
                size="sm"
                value={code}
                aria-label={gt`Sign-in code`}
                placeholder={
                  account.provider === "google"
                    ? gt`The address the browser ended on`
                    : gt`The code the page shows`
                }
                onChange={(event) => setCode(event.target.value)}
              />
              <Button type="submit" size="sm" disabled={busy || !code.trim()}>
                {gt`Send`}
              </Button>
            </form>
          ) : null}
        </div>
      ) : null}
      {account.actions?.length ? (
        <div className="flex flex-wrap gap-2">
          {account.actions.map((action) => (
            <Button
              key={action.action}
              size="sm"
              variant={action.danger ? "destructive-outline" : "outline"}
              disabled={busy}
              onClick={() => act(action.action)}
            >
              {action.label}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function AccountsSection() {
  const gt = useGT();
  const hub = useHubConnection();
  const [page, setPage] = useState<AccountsPage | null>(null);
  const [view, setView] = useState<AccountView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (hub) setPage(await hub.call<AccountsPage>("accounts.page"));
  }, [hub]);

  useEffect(() => {
    load().catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }, [load]);

  const waiting = view?.signin?.busy === true;
  const openId = view?.id;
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

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
    setBusy(false);
  };
  const act = (params: Record<string, string>) =>
    run(async () => {
      const answer = await hub!.call<AccountAnswer>("account.act", params);
      setView(answer.account ?? null);
      await load();
    });

  const row = (account: AccountRow) => {
    const isOpen = view?.id === account.id;
    const manageable = account.open !== false && account.id !== "";
    return (
      <SettingsRow
        key={account.id || `own:${account.provider}`}
        title={
          <span className="flex items-center gap-2">
            {account.label || account.email}
            {account.line ? (
              <Badge variant={badgeVariant(account.tone)}>{account.line}</Badge>
            ) : null}
          </span>
        }
        description={[
          account.email !== account.label ? account.email : "",
          account.hold || account.limits,
        ]
          .filter(Boolean)
          .join(" · ")}
        control={
          manageable ? (
            <Button
              size="sm"
              variant={account.state === "connected" || isOpen ? "outline" : "default"}
              disabled={busy}
              onClick={() =>
                isOpen
                  ? setView(null)
                  : void run(async () => {
                      const answer = await hub!.call<AccountAnswer>("account.view", {
                        profile: account.id,
                      });
                      setView(answer.account ?? null);
                    })
              }
            >
              {isOpen ? gt`Close` : account.state === "connected" ? gt`Manage` : gt`Sign in`}
            </Button>
          ) : undefined
        }
      >
        {isOpen && view ? details(view) : null}
      </SettingsRow>
    );
  };

  const details = (account: AccountView) => (
    <AccountDetails
      account={account}
      busy={busy}
      act={(action, extra) =>
        void act({ profile: account.id, provider: account.provider, action, ...extra })
      }
    />
  );

  if (!page && !error) return null;
  const known = new Set(
    page?.providers.flatMap((group) => group.accounts.map((account) => account.id)),
  );
  return (
    <SettingsSection id="accounts" title={gt`Sign-ins`} description={page?.note}>
      {error ? (
        <Alert variant="error" size="compact" className="rounded-b-none border-0">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {(page?.own ?? []).map(row)}
      {(page?.providers ?? []).flatMap((group) => {
        if (!group.add && !group.note && group.accounts.length === 0) return [];
        const added = view && !known.has(view.id) && isAddedTo(group.provider, view) ? view : null;
        return [
          <SettingsRow
            key={`group:${group.provider}`}
            title={group.title}
            description={group.note}
            control={
              group.add ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void act({ provider: group.provider, action: "add" })}
                >
                  {group.add}
                </Button>
              ) : undefined
            }
          >
            {added ? details(added) : null}
          </SettingsRow>,
          ...group.accounts.map(row),
        ];
      })}
    </SettingsSection>
  );
}
