import { useEffect, useState } from "react";

import { Alert, AlertDescription } from "~/components/ui/alert";
import { liveHub } from "@t3tools/backplane/connection";
import type { AccountsPage, AccountView } from "@t3tools/backplane/accounts";
import { AccountDetails, type AccountAnswer } from "../settings/AccountsSection";
import { refreshOnboarding, useOnboarding } from "./state";

const POLL_MS = 2_000;

/** The sign-in a press on Connect started: the link to open, or the code the page gives. */
export function ConnectAgent({ profile }: { readonly profile: string }) {
  const [account, setAccount] = useState<AccountView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const isConnected = (page: AccountsPage) =>
      page.providers.some((group) =>
        group.accounts.some((entry) => entry.id === profile && entry.state === "connected"),
      );
    const read = async () => {
      try {
        const hub = liveHub();
        if (!hub) {
          // Back in a moment; the hub is being reached again.
          timer = setTimeout(() => void read(), POLL_MS);
          return;
        }
        const answer = await hub.call<AccountAnswer>("account.view", { profile });
        if (stopped) return;
        const next = answer.account ?? null;
        if (
          !next ||
          next.signin?.done === true ||
          isConnected(await hub.call<AccountsPage>("accounts.page"))
        ) {
          useOnboarding.setState({ connecting: null });
          await refreshOnboarding();
          return;
        }
        setAccount(next);
      } catch (cause) {
        if (!stopped) setError(cause instanceof Error ? cause.message : String(cause));
      }
      if (!stopped) timer = setTimeout(() => void read(), POLL_MS);
    };
    void read();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [profile]);

  const act = async (action: string, extra?: Record<string, string>) => {
    const hub = liveHub();
    if (!hub || !account) return;
    setBusy(true);
    setError(null);
    try {
      const answer = await hub.call<AccountAnswer>("account.act", {
        profile: account.id,
        provider: account.provider,
        action,
        ...extra,
      });
      setAccount(answer.account ?? null);
      if (action === "cancel" || action === "remove") {
        useOnboarding.setState({ connecting: null });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
    setBusy(false);
  };

  return (
    <>
      {error ? (
        <Alert variant="error" size="compact">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {account ? (
        <AccountDetails account={account} busy={busy} act={(...press) => void act(...press)} />
      ) : null}
    </>
  );
}
