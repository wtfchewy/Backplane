/** What an agent was told when it started: instruction files, prompt, skills and project servers. */
import { T, useGT, Var } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { DialogDescription, DialogHeader, DialogPanel, DialogTitle } from "~/components/ui/dialog";
import { Spinner } from "~/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { formatBytes } from "~/lib/formatBytes";
import { liveHub } from "@t3tools/backplane/connection";
import { reason } from "@t3tools/backplane/rpc";
import type {
  AgentContext,
  ContextInstruction,
  ContextServerFile,
  ContextSkill,
} from "@t3tools/backplane/threadPanels";

type Tab = "files" | "prompt" | "skills" | "servers";

export function ThreadContext({ thread }: { readonly thread: string }) {
  const gt = useGT();
  const [context, setContext] = useState<AgentContext | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("files");
  const ask = useCallback(
    (method: string, extra: Readonly<Record<string, string>> = {}) => {
      const hub = liveHub();
      if (!hub) return;
      setBusy(true);
      setProblem(null);
      void hub
        .call<AgentContext>(method, { thread, ...extra })
        .then(setContext, (error: unknown) => setProblem(reason(error)))
        .finally(() => setBusy(false));
    },
    [thread],
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the agent's context when the dialog opens
  useEffect(() => ask("thread.context"), [ask]);
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Context & prompt</T>
        </DialogTitle>
        <DialogDescription className="truncate">{context?.cwd ?? ""}</DialogDescription>
        <ToggleGroup
          aria-label={gt`Context & prompt`}
          value={[tab]}
          onValueChange={([next]) => {
            if (next) setTab(next as Tab);
          }}
        >
          <ToggleGroupItem value="files">{gt`Instructions`}</ToggleGroupItem>
          <ToggleGroupItem value="prompt">{gt`Prompt`}</ToggleGroupItem>
          <ToggleGroupItem value="skills">{gt`Skills`}</ToggleGroupItem>
          <ToggleGroupItem value="servers">{gt`MCP servers`}</ToggleGroupItem>
        </ToggleGroup>
      </DialogHeader>
      <DialogPanel>
        {problem ? (
          <p role="alert" className="pb-3 text-destructive-foreground text-sm">
            {problem}
          </p>
        ) : null}
        {context === null ? (
          problem ? null : (
            <Spinner className="size-4 text-muted-foreground" />
          )
        ) : tab === "files" ? (
          <Files files={context.instructions} />
        ) : tab === "prompt" ? (
          <Prompt context={context} />
        ) : tab === "skills" ? (
          <Skills skills={context.skills} />
        ) : (
          <Servers
            files={context.mcp}
            busy={busy}
            decide={(file, action) =>
              ask("thread.context.mcp", { action, path: file.path, sha256: file.sha256 })
            }
          />
        )}
      </DialogPanel>
    </>
  );
}

const Nothing = ({ children }: { readonly children: ReactNode }) => (
  <p className="text-muted-foreground text-sm">{children}</p>
);

const Code = ({ children }: { readonly children: string }) => (
  <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 font-mono text-xs">
    {children}
  </pre>
);

function Fold(props: { readonly head: ReactNode; readonly children: ReactNode }) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-sm outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRightIcon
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-90"
        />
        {props.head}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="flex flex-col gap-2 py-2 pl-7">{props.children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** The hub's word for a file, skill or server, in the reader's language. */
function Status({ word }: { readonly word: string }) {
  const gt = useGT();
  const words: Record<string, string> = {
    Native: gt`Loaded by the agent`,
    Injected: gt`In the prompt`,
    Enabled: gt`On`,
    Disabled: gt`Off`,
    Untrusted: gt`Not trusted yet`,
    Invalid: gt`Cannot be read`,
  };
  const warn = word === "Untrusted" || word === "Invalid";
  return (
    <Badge variant={warn ? "warning" : "outline"} size="sm" className="ml-auto shrink-0">
      {words[word] ?? word}
    </Badge>
  );
}

function Files({ files }: { readonly files: ReadonlyArray<ContextInstruction> }) {
  if (files.length === 0) {
    return (
      <Nothing>
        <T>This project has no instruction files, such as AGENTS.md or CLAUDE.md.</T>
      </Nothing>
    );
  }
  return files.map((file) => (
    <Fold
      key={file.path}
      head={
        <>
          <span className="min-w-0 truncate font-mono text-xs">{file.path}</span>
          <span className="shrink-0 text-muted-foreground text-xs">
            <T>
              <Var>{formatBytes(file.bytes)}</Var>, about <Var>{file.estimated_tokens}</Var> tokens
            </T>
          </span>
          <Status word={file.status} />
        </>
      }
    >
      <Code>{file.preview}</Code>
      {file.note ? <Nothing>{file.note}</Nothing> : null}
    </Fold>
  ));
}

function Prompt({ context }: { readonly context: AgentContext }) {
  const gt = useGT();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const parts = [
    [gt`Backplane`, context.sections.base],
    [gt`Project instructions`, context.sections.instructions],
    [gt`Skills list`, context.sections.skills],
  ] as const;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Nothing>
          <T>What Backplane adds at the start. Agents also load their own files.</T>
        </Nothing>
        <Button
          size="xs"
          variant="outline"
          onClick={() => copyToClipboard(context.prompt, undefined)}
        >
          {isCopied ? <T>Copied</T> : <T>Copy</T>}
        </Button>
      </div>
      {parts.map(([title, text]) =>
        text ? (
          <section key={title} className="flex flex-col gap-1.5">
            <h3 className="font-medium text-sm">{title}</h3>
            <Code>{text}</Code>
          </section>
        ) : null,
      )}
    </div>
  );
}

function Skills({ skills }: { readonly skills: ReadonlyArray<ContextSkill> }) {
  const gt = useGT();
  const scopes = [
    ["Project", gt`This project`],
    ["User", gt`Yours`],
    ["Bundled", gt`Come with Backplane`],
  ] as const;
  if (skills.length === 0) {
    return (
      <Nothing>
        <T>This agent has no skills.</T>
      </Nothing>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {scopes.map(([scope, title]) => {
        const held = skills.filter((skill) => skill.scope === scope);
        return held.length === 0 ? null : (
          <section key={scope} className="flex flex-col gap-1">
            <h3 className="font-medium text-sm">{title}</h3>
            {held.map((skill) => (
              <Fold
                key={skill.path}
                head={
                  <>
                    <span className="min-w-0 truncate">{skill.name}</span>
                    <Status word={skill.status} />
                  </>
                }
              >
                <p className="text-sm">{skill.description}</p>
                <p className="break-all font-mono text-muted-foreground text-xs">{skill.path}</p>
              </Fold>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function Servers(props: {
  readonly files: ReadonlyArray<ContextServerFile>;
  readonly busy: boolean;
  readonly decide: (file: ContextServerFile, action: "trust" | "enable" | "disable") => void;
}) {
  const { files, busy, decide } = props;
  if (files.length === 0) {
    return (
      <Nothing>
        <T>This project brings no MCP servers of its own.</T>
      </Nothing>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {files.map((file) => (
        <section key={file.path} className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <h3 className="min-w-0 truncate font-mono text-xs">{file.path}</h3>
            <Status word={file.state} />
            {file.state === "Untrusted" ? (
              <Button size="xs" disabled={busy} onClick={() => decide(file, "trust")}>
                <T>Trust and turn on</T>
              </Button>
            ) : file.state === "Enabled" ? (
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() => decide(file, "disable")}
              >
                <T>Turn off</T>
              </Button>
            ) : file.state === "Disabled" ? (
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() => decide(file, "enable")}
              >
                <T>Turn on</T>
              </Button>
            ) : null}
          </div>
          {file.error ? <p className="text-sm text-warning-foreground">{file.error}</p> : null}
          {file.servers.map((server) => (
            <div key={server.name} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 text-sm">
                {server.name}
                <Status word={server.status} />
              </div>
              <Code>{server.url || [server.command, ...server.args].join(" ")}</Code>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
