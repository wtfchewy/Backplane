/**
 * The provider accounts this hub signs in (data/1 `accounts.page`, `account.view`, `account.act`).
 * The hub runs each sign-in and keeps the credential; a page gets a link, a code to enter, or a
 * box for what the provider's page ends on.
 */
import type { HubTone } from "./settingsRows.ts";

export interface AccountRow {
  readonly id: string;
  readonly provider: string;
  readonly label?: string;
  readonly email?: string;
  readonly state?: string;
  readonly line?: string;
  readonly tone?: HubTone;
  readonly limits?: string;
  readonly hold?: string;
  /** False for the CLI's own sign-in, which has nothing to manage here. */
  readonly open?: boolean;
}

export interface AccountProvider {
  readonly provider: string;
  readonly title: string;
  /** The Add button's words, or "" where none can be added. */
  readonly add: string;
  readonly note?: string;
  readonly accounts: ReadonlyArray<AccountRow>;
}

export interface AccountsPage {
  readonly providers: ReadonlyArray<AccountProvider>;
  readonly own: ReadonlyArray<AccountRow>;
  readonly error?: string;
  readonly note?: string;
}

export interface AccountSignIn {
  readonly url?: string;
  readonly code?: string;
  readonly paste?: boolean;
  readonly text?: string;
  readonly error?: string;
  readonly busy?: boolean;
  readonly done?: boolean;
}

export interface AccountView {
  readonly id: string;
  readonly provider: string;
  readonly title?: string;
  readonly message?: string;
  readonly limits?: ReadonlyArray<string>;
  readonly signin?: AccountSignIn | null;
  readonly actions?: ReadonlyArray<{
    readonly label: string;
    readonly action: string;
    readonly danger?: boolean;
  }>;
}

/** https, or http to this computer. Anything else a hub answers is not opened. */
export function safeSignInUrl(url: string | undefined): string | null {
  try {
    const parsed = new URL(url ?? "");
    if (parsed.username || parsed.password) return null;
    const local = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
    return parsed.protocol === "https:" || (parsed.protocol === "http:" && local)
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

/** `claude-sync` accounts are Claude's, kept in a group of their own. */
const providerOfGroup = (group: string) => (group === "claude-sync" ? "claude" : group);

/** The group an account being added is drawn under: it is not in the list yet. */
export const isAddedTo = (group: string, view: AccountView) =>
  (view.title === "Claude (sync)" ? "claude-sync" : view.provider) === group &&
  providerOfGroup(group) === view.provider;
