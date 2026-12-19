/** Setup on screen. The hub says what each step holds; this draws it with the app's components. */
import { ThreadId } from "@t3tools/contracts";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { CheckIcon, CloudIcon, LaptopIcon, MinusIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";

import { BrandMark } from "~/components/BrandMark";
import { SecretInput } from "~/components/settings/SecretInput";
import { SettingsGroup } from "~/components/settings/SettingsGroup";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { ScrollArea } from "~/components/ui/scroll-area";
import { Spinner } from "~/components/ui/spinner";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";

import type { Crew } from "@t3tools/backplane/crew";
import { descriptorOf } from "@t3tools/backplane/environment";
import type { HubConnection } from "@t3tools/backplane/hub";
import { HubRowActionsProvider, HubRowView } from "../settings/HubRows";
import { inThisApp, openableUrl, type HubRow } from "@t3tools/backplane/settingsRows";
import { useHubConnection } from "../settings/useHubSettings";
import { CatStep, isCatRow } from "./CatStep";
import { ConnectAgent } from "./ConnectAgent";
import {
  leaveOnboarding,
  pressOnboarding,
  refreshOnboarding,
  typeOnboarding,
  useOnboarding,
  type Tour,
  type TourSignIn,
} from "./state";

/** Installs and sign-ins move on without a push. */
const REFRESH_MS = 2_000;

function usePress() {
  const navigate = useNavigate();
  return (action: string, value = "") => {
    if (action === "open-url") {
      const url = openableUrl(value);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    } else if (action === "copy") {
      void writeTextToClipboard(value);
    } else if (action === "ob-open-accounts") {
      leaveOnboarding();
      void navigate({ to: "/settings/accounts" });
    } else void pressOnboarding(action, value);
  };
}

function StepRail({ tour }: { readonly tour: Tour }) {
  const gt = useGT();
  return (
    <nav
      aria-label={gt`Setup`}
      className="flex w-60 shrink-0 flex-col gap-6 border-e border-sidebar-border bg-sidebar p-4 text-sidebar-foreground max-md:hidden"
    >
      <div className="flex items-center gap-2 px-2 pt-1">
        <BrandMark aria-hidden className="size-5" />
        {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product wordmark */}
        <span className="text-base font-medium tracking-tight">Backplane</span>
      </div>
      <ol className="flex flex-col gap-0.5">
        {tour.steps.map((step, index) => {
          const here = step.id === tour.id;
          return (
            <li key={step.id}>
              <button
                type="button"
                aria-current={here ? "step" : undefined}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-sm outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring",
                  here
                    ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                    : "text-sidebar-muted-foreground",
                )}
                onClick={() => void pressOnboarding("ob-go", step.id)}
              >
                <span
                  aria-hidden
                  className={cn(
                    "grid size-5 shrink-0 place-items-center rounded-full text-xs ring-1 ring-inset",
                    step.state === "done"
                      ? "bg-primary text-primary-foreground ring-primary"
                      : here
                        ? "text-primary ring-primary"
                        : "ring-border",
                  )}
                >
                  {step.state === "done" ? (
                    <CheckIcon className="size-3" />
                  ) : step.state === "skipped" ? (
                    <MinusIcon className="size-3" />
                  ) : (
                    index + 1
                  )}
                </span>
                {step.title}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Heading({ tour, trailing }: { readonly tour: Tour; readonly trailing?: ReactNode }) {
  return (
    <header className="flex flex-col gap-2">
      <div
        className={cn(
          "flex items-start gap-4",
          trailing ? "justify-between" : "in-[.text-center]:justify-center",
        )}
      >
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{tour.title}</h1>
        {trailing}
      </div>
      {tour.body ? <p className="text-sm text-muted-foreground text-pretty">{tour.body}</p> : null}
    </header>
  );
}

function Welcome({ tour }: { readonly tour: Tour }) {
  const gt = useGT();
  const press = usePress();
  const usage = tour.rows?.find((row) =>
    row.buttons?.some((button) => button.action === "ob-usage"),
  );
  const on = usage?.buttons?.find((button) => button.label === "On")?.on === true;
  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <BrandMark aria-hidden className="size-14" />
      <Heading tour={tour} />
      <Button size="lg" onClick={() => press("ob-next")}>
        {tour.next}
      </Button>
      {usage ? (
        <Button
          variant="ghost-muted"
          size="sm"
          aria-pressed={on}
          onClick={() => press("ob-usage", on ? "off" : "on")}
        >
          {on ? gt`Anonymous usage: On` : gt`Anonymous usage: Off`}
        </Button>
      ) : null}
    </div>
  );
}

function Choices({ tour }: { readonly tour: Tour }) {
  const press = usePress();
  return (
    <div className="flex flex-col gap-6">
      <Heading tour={tour} />
      <div className="grid gap-3 sm:grid-cols-2">
        {(tour.choice_cards ?? []).map((card) => {
          const Icon = card.icon === "cloud" ? CloudIcon : LaptopIcon;
          return (
            <div
              key={card.id}
              className={cn(
                "flex flex-col gap-3 rounded-xl border bg-card p-4",
                card.chosen && "border-primary",
              )}
            >
              <div className="flex items-center gap-2 text-sm font-medium">
                <Icon aria-hidden className="size-4 text-muted-foreground" />
                {card.title}
                {card.chosen ? (
                  <Badge variant="secondary" className="ms-auto">
                    <T>Chosen</T>
                  </Badge>
                ) : null}
              </div>
              <p className="flex-1 text-sm text-muted-foreground">{card.desc}</p>
              <Button variant="outline" onClick={() => press(card.action, card.value)}>
                {card.cta}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SignInForm({ tour, form }: { readonly tour: Tour; readonly form: TourSignIn }) {
  const gt = useGT();
  const press = usePress();
  const typed = useOnboarding((state) => state.typed);
  const providers = (
    <>
      <Button
        variant={form.show_token ? "outline" : "default"}
        onClick={() => press("ob-cloud-signin", "google")}
      >
        {gt`Continue with Google`}
      </Button>
      <Button variant="outline" onClick={() => press("ob-cloud-signin", "github")}>
        {gt`Continue with GitHub`}
      </Button>
    </>
  );
  const refused =
    form.error_title || form.error_detail ? (
      <Alert variant="error">
        {form.error_title ? <AlertTitle>{form.error_title}</AlertTitle> : null}
        {form.error_detail ? <AlertDescription>{form.error_detail}</AlertDescription> : null}
      </Alert>
    ) : null;
  const field = (name: string, label: string, value: string | undefined, placeholder: string) => (
    <Label className="flex flex-col items-start gap-2">
      {label}
      <Input
        autoComplete="off"
        placeholder={placeholder}
        value={typed[name] ?? value ?? ""}
        onChange={(event) => typeOnboarding(name, event.target.value)}
      />
    </Label>
  );
  return (
    <div className="flex flex-col gap-6">
      <Heading tour={tour} />
      <div className="flex max-w-sm flex-col gap-3">
        {form.mode === "waiting" ? (
          <>
            <Button
              disabled={!openableUrl(form.open_url ?? "")}
              onClick={() => press("open-url", form.open_url)}
            >
              {gt`Open sign-in page`}
            </Button>
            <Button variant="outline" onClick={() => press("ob-cloud-cancel")}>
              {gt`Cancel`}
            </Button>
          </>
        ) : form.mode === "signed_in" ? (
          <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <p className="text-sm font-medium">{form.who}</p>
            {form.seat_line ? <Badge variant="secondary">{form.seat_line}</Badge> : null}
            {form.link_note ? (
              <p className="text-sm text-muted-foreground">{form.link_note}</p>
            ) : null}
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => press("ob-open-accounts")}>
                {gt`Manage`}
              </Button>
              <Button size="sm" variant="outline" onClick={() => press("ob-cloud-signout")}>
                {gt`Sign out`}
              </Button>
            </div>
          </div>
        ) : form.mode === "policy_blocked" ? (
          <>
            {refused}
            {providers}
            <Button variant="ghost-muted" onClick={() => press("ob-cloud-signout")}>
              {gt`Sign out`}
            </Button>
          </>
        ) : (
          <>
            {refused}
            {providers}
            {field("obcloudorg", gt`Organization`, form.org, gt`Organization slug (optional)`)}
            {form.show_server
              ? field("obcloudurl", gt`Server address`, form.server_url, gt`Server address`)
              : null}
            {form.show_token ? (
              <form
                className="flex flex-col gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  press("ob-cloud-token");
                }}
              >
                <Label className="flex flex-col items-start gap-2">
                  {gt`API token`}
                  <SecretInput
                    placeholder={gt`Personal API token (bpe_u_…)`}
                    value={typed["obcloudtoken"] ?? ""}
                    onChange={(event) => typeOnboarding("obcloudtoken", event.target.value)}
                  />
                </Label>
                <Button type="submit" disabled={!typed["obcloudtoken"]?.trim()}>
                  {gt`Connect with token`}
                </Button>
              </form>
            ) : null}
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="ghost-muted"
                onClick={() => press("ob-cloud-token-toggle")}
              >
                {form.show_token ? gt`Hide API token` : gt`Use API token`}
              </Button>
              <Button
                size="sm"
                variant="ghost-muted"
                onClick={() => press("ob-cloud-server-toggle")}
              >
                {form.show_server ? gt`Hide custom server` : gt`Custom server`}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Rows({ rows }: { readonly rows: ReadonlyArray<HubRow> }) {
  const press = usePress();
  const typed = useOnboarding((state) => state.typed);
  const pending = useOnboarding((state) => state.pending);
  const connecting = useOnboarding((state) => state.connecting);
  if (rows.length === 0) return null;
  return (
    <HubRowActionsProvider
      value={{
        page: "setup",
        pending,
        typed,
        type: typeOnboarding,
        press: (button) => press(button.action, button.value),
      }}
    >
      <SettingsGroup>
        {rows.map(inThisApp).map((row, index) => (
          // Two rows may share a label.
          // oxlint-disable-next-line react/no-array-index-key
          <HubRowView key={`${row.label ?? ""}:${index}`} row={row}>
            {connecting !== null &&
            row.buttons?.some(
              (button) => button.action === "ob-connect" && button.value === connecting.provider,
            ) ? (
              <ConnectAgent profile={connecting.profile} />
            ) : null}
          </HubRowView>
        ))}
      </SettingsGroup>
    </HubRowActionsProvider>
  );
}

function Done({ tour }: { readonly tour: Tour }) {
  const gt = useGT();
  const press = usePress();
  const { email, pricing_line: pricing } = tour.org_configured ?? {};
  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-success/10 text-success">
        <CheckIcon aria-hidden className="size-6" />
      </span>
      <Heading tour={tour} />
      {email ? <p className="text-sm">{email}</p> : null}
      {pricing ? <Badge variant="secondary">{pricing}</Badge> : null}
      <Button size="lg" onClick={() => press("ob-uber-open")}>
        {gt`Open workspace`}
      </Button>
      <div className="w-full text-start empty:hidden">
        <Rows rows={tour.rows ?? []} />
      </div>
    </div>
  );
}

function Task({ tour }: { readonly tour: Tour }) {
  const press = usePress();
  const rows = tour.rows ?? [];
  const cat = rows.find(isCatRow);
  const refresh = tour.refresh_action;
  return (
    <div className="flex flex-col gap-6">
      <Heading
        tour={tour}
        trailing={
          refresh ? (
            <Button size="sm" variant="outline" onClick={() => press(refresh)}>
              <T>Refresh</T>
            </Button>
          ) : null
        }
      />
      {cat ? <CatStep row={cat} /> : null}
      <Rows rows={rows.filter((row) => !isCatRow(row))} />
    </div>
  );
}

function Step({ tour }: { readonly tour: Tour }) {
  if (tour.id === "welcome") return <Welcome tour={tour} />;
  if (tour.id === "done") return <Done tour={tour} />;
  if (tour.choice_cards?.length) return <Choices tour={tour} />;
  if (tour.enterprise_form) return <SignInForm tour={tour} form={tour.enterprise_form} />;
  return <Task tour={tour} />;
}

export function Onboarding({ tour }: { readonly tour: Tour }) {
  const gt = useGT();
  const press = usePress();
  const pending = useOnboarding((state) => state.pending);
  const error = useOnboarding((state) => state.error);
  // These two steps have their one way on in the middle of the page.
  const ownNext = tour.id === "welcome" || tour.id === "done";
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={gt`Set up Backplane`}
      data-testid="onboarding"
      data-step={tour.id}
      className="fixed inset-0 z-50 flex bg-background text-foreground"
    >
      <StepRail tour={tour} />
      <main className="flex min-w-0 flex-1 flex-col">
        <ScrollArea className="min-h-0 flex-1">
          <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center px-6 py-12">
            {tour.counter && !ownNext ? (
              <p className="pb-2 text-xs text-muted-foreground tabular-nums">{tour.counter}</p>
            ) : null}
            <Step tour={tour} />
          </div>
        </ScrollArea>
        <footer className="flex min-h-16 has-[>p:only-child:empty]:hidden shrink-0 items-center gap-2 border-t px-6 py-3">
          {!tour.first && tour.back ? (
            <Button variant="outline" disabled={pending !== null} onClick={() => press("ob-back")}>
              {tour.back}
            </Button>
          ) : null}
          <p role="alert" className="min-w-0 flex-1 truncate text-sm text-destructive-foreground">
            {error}
          </p>
          {tour.skip ? (
            <Button
              variant="ghost-muted"
              disabled={pending !== null}
              onClick={() => press("ob-skip")}
            >
              {tour.skip}
            </Button>
          ) : null}
          {!ownNext && tour.next ? (
            <Button
              variant={tour.quiet_next ? "outline" : "default"}
              disabled={pending !== null}
              onClick={() => press("ob-next")}
            >
              {pending?.startsWith("ob-next") ? <Spinner className="size-4" /> : null}
              {tour.next}
            </Button>
          ) : null}
        </footer>
      </main>
    </div>
  );
}

/** The assistant's chat. A new one takes the hub a moment to make. */
async function assistantChat(hub: HubConnection) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const { bots } = await hub.call<Crew>("bots.list");
    const assistant = bots.find((bot) => bot.uber);
    if (assistant?.thread) {
      return {
        environmentId: descriptorOf(await hub.hello).environmentId,
        threadId: ThreadId.make(assistant.thread),
      };
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return null;
}

/** Shows setup over the app while the hub has a step for this person. */
export function OnboardingGate({ children }: { readonly children: ReactNode }) {
  const hub = useHubConnection();
  const tour = useOnboarding((state) => state.tour);
  // A link straight to a settings page shows that page; setup waits behind it.
  const inSettings = useLocation({ select: ({ pathname }) => pathname.startsWith("/settings") });
  const open = tour !== null && !inSettings;
  useEffect(() => {
    if (!hub) return;
    void refreshOnboarding();
    if (!open) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refreshOnboarding();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [hub, open]);
  const opensAssistant = useOnboarding((state) => state.opensAssistant);
  const navigate = useNavigate();
  useEffect(() => {
    if (!hub || !opensAssistant) return;
    useOnboarding.setState({ opensAssistant: false });
    void assistantChat(hub).then((params) => {
      if (params) void navigate({ to: "/$environmentId/$threadId", params });
    });
  }, [hub, opensAssistant, navigate]);
  return (
    <>
      {/* What is behind setup cannot take a key or a click. */}
      <div className="contents" inert={open}>
        {children}
      </div>
      {tour && open ? <Onboarding tour={tour} /> : null}
    </>
  );
}
