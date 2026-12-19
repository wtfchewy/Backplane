/** What an agent was told when it started: instruction files, prompt, skills and project servers. */
import { type StaticScreenProps, useNavigation } from "@react-navigation/native";
import { reason } from "@t3tools/backplane/rpc";
import type {
  AgentContext,
  ContextInstruction,
  ContextServerFile,
  ContextSkill,
} from "@t3tools/backplane/threadPanels";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { formatBytes } from "@t3tools/shared/formatBytes";
import { useGT } from "gt-react-native";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { AppActivityIndicator } from "../../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../../components/ui/AppSymbol";
import { AppText as Text } from "../../../components/ui/AppText";
import { Chip } from "../../../components/ui/Chip";
import { ErrorBanner } from "../../../components/ui/ErrorBanner";
import { ListSection } from "../../../components/ui/ListSection";
import { SegmentedControl } from "../../../components/ui/SegmentedControl";
import { SheetHeader } from "../../../components/ui/SheetHeader";
import { useHub } from "../../settings/hub/useHub";
import { CopyTextButton } from "../CopyTextButton";
import { SheetBody } from "./SheetBody";

type Tab = "files" | "prompt" | "skills" | "servers";

export function ThreadContextSheet({
  route,
}: StaticScreenProps<{ readonly environmentId: EnvironmentId; readonly threadId: ThreadId }>) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environmentId, threadId } = route.params;
  const hub = useHub(environmentId);
  const [context, setContext] = useState<AgentContext | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("files");
  const ask = useCallback(
    (method: string, extra: Readonly<Record<string, string>> = {}) => {
      if (!hub) return;
      setBusy(true);
      setProblem(null);
      void hub
        .call<AgentContext>(method, { thread: threadId, ...extra })
        .then(setContext, (error: unknown) => setProblem(reason(error)))
        .finally(() => setBusy(false));
    },
    [hub, threadId],
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the agent's context when the sheet opens
  useEffect(() => ask("thread.context"), [ask]);
  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <SheetHeader title={gt`Context & prompt`} onClose={() => navigation.goBack()} />
      <SheetBody>
        <SegmentedControl<Tab>
          role="tab"
          options={[
            { value: "files", label: gt`Files` },
            { value: "prompt", label: gt`Prompt` },
            { value: "skills", label: gt`Skills` },
            { value: "servers", label: gt`MCP` },
          ]}
          selected={tab}
          onSelect={setTab}
        />
        {problem ? <ErrorBanner message={problem} /> : null}
        {context === null ? (
          problem ? null : (
            <AppActivityIndicator />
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
      </SheetBody>
    </View>
  );
}

const Nothing = ({ children }: { readonly children: string }) => (
  <Text className="pt-4 text-center text-sm text-foreground-muted">{children}</Text>
);

const Code = ({ children }: { readonly children: string }) => (
  <ScrollView
    className="max-h-72 grow-0 rounded-xl border border-border"
    contentContainerClassName="p-3"
    nestedScrollEnabled
    alwaysBounceVertical={false}
  >
    <Text selectable className="font-mono text-xs text-foreground">
      {children}
    </Text>
  </ScrollView>
);

function Fold(props: {
  readonly title: string;
  readonly mono?: boolean;
  readonly about: string;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="min-h-14 flex-row items-center gap-3 px-4 py-3 active:opacity-60"
        onPress={() => setOpen(!open)}
      >
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className={props.mono ? "font-mono text-sm" : "text-base text-foreground"}>
            {props.title}
          </Text>
          <Text className="text-sm text-foreground-muted">{props.about}</Text>
        </View>
        <SymbolView
          name={open ? "chevron.down" : "chevron.right"}
          size={14}
          tintColorClassName="accent-chevron"
        />
      </Pressable>
      {open ? <View className="gap-2 px-4 pb-4">{props.children}</View> : null}
    </View>
  );
}

/** The hub's word for a file, skill or server, in the reader's language. */
function useStatus() {
  const gt = useGT();
  const words: Readonly<Record<string, string>> = {
    Native: gt`Loaded by the agent`,
    Injected: gt`In the prompt`,
    Enabled: gt({ context: "state of a project server" })`On`,
    Disabled: gt({ context: "state of a project server" })`Off`,
    Untrusted: gt`Not trusted yet`,
    Invalid: gt`Cannot be read`,
  };
  return (word: string) => words[word] ?? word;
}

function Files({ files }: { readonly files: ReadonlyArray<ContextInstruction> }) {
  const gt = useGT();
  const status = useStatus();
  if (files.length === 0) {
    return (
      <Nothing>{gt`This project has no instruction files, such as AGENTS.md or CLAUDE.md.`}</Nothing>
    );
  }
  return (
    <ListSection>
      {files.map((file) => (
        <Fold
          key={file.path}
          mono
          title={file.path}
          about={gt`${{ status: status(file.status) }} · ${{ size: formatBytes(file.bytes) }}, about ${{ tokens: file.estimated_tokens }} tokens`}
        >
          <Code>{file.preview}</Code>
          {file.note ? <Text className="text-sm text-foreground-muted">{file.note}</Text> : null}
        </Fold>
      ))}
    </ListSection>
  );
}

function Prompt({ context }: { readonly context: AgentContext }) {
  const gt = useGT();
  const parts = [
    [gt`Backplane`, context.sections.base],
    [gt`Project instructions`, context.sections.instructions],
    [gt`Skills list`, context.sections.skills],
  ] as const;
  return (
    <View className="gap-5">
      <View className="flex-row items-center gap-3 px-2">
        <Text className="min-w-0 flex-1 text-sm text-foreground-muted">
          {gt`What Backplane adds at the start. Agents also load their own files.`}
        </Text>
        <CopyTextButton accessibilityLabel={gt`Copy prompt`} text={context.prompt} />
      </View>
      {parts.map(([title, text]) =>
        text ? (
          <View key={title} className="gap-2">
            <Text textRole="footnote" className="px-2 font-t3-medium text-foreground-muted">
              {title}
            </Text>
            <Code>{text}</Code>
          </View>
        ) : null,
      )}
    </View>
  );
}

function Skills({ skills }: { readonly skills: ReadonlyArray<ContextSkill> }) {
  const gt = useGT();
  const status = useStatus();
  if (skills.length === 0) return <Nothing>{gt`This agent has no skills.`}</Nothing>;
  const scopes = [
    ["Project", gt`This project`],
    ["User", gt`Yours`],
    ["Bundled", gt`Come with Backplane`],
  ] as const;
  return scopes.map(([scope, title]) => {
    const held = skills.filter((skill) => skill.scope === scope);
    return held.length === 0 ? null : (
      <ListSection key={scope} title={title}>
        {held.map((skill) => (
          <Fold key={skill.path} title={skill.name} about={status(skill.status)}>
            <Text className="text-sm text-foreground">{skill.description}</Text>
            <Text selectable className="font-mono text-xs text-foreground-muted">
              {skill.path}
            </Text>
          </Fold>
        ))}
      </ListSection>
    );
  });
}

function Servers(props: {
  readonly files: ReadonlyArray<ContextServerFile>;
  readonly busy: boolean;
  readonly decide: (file: ContextServerFile, action: "trust" | "enable" | "disable") => void;
}) {
  const gt = useGT();
  const status = useStatus();
  const { files, busy, decide } = props;
  if (files.length === 0) {
    return <Nothing>{gt`This project brings no MCP servers of its own.`}</Nothing>;
  }
  const button = (file: ContextServerFile) =>
    file.state === "Untrusted"
      ? { label: gt`Trust and turn on`, action: "trust" as const }
      : file.state === "Enabled"
        ? { label: gt`Turn off`, action: "disable" as const }
        : file.state === "Disabled"
          ? { label: gt`Turn on`, action: "enable" as const }
          : null;
  return files.map((file) => {
    const act = button(file);
    return (
      <View key={file.path} className="gap-3 rounded-[20px] border border-border p-4">
        <View className="gap-0.5">
          <Text selectable className="font-mono text-sm text-foreground">
            {file.path}
          </Text>
          <Text className="text-sm text-foreground-muted">{status(file.state)}</Text>
        </View>
        {file.error ? <Text className="text-sm text-warning-foreground">{file.error}</Text> : null}
        {file.servers.map((server) => (
          <View key={server.name} className="gap-1.5">
            <Text className="text-sm text-foreground">
              {server.name} · {status(server.status)}
            </Text>
            <Code>{server.url || [server.command, ...server.args].join(" ")}</Code>
          </View>
        ))}
        {act ? (
          <View className="flex-row">
            <Chip
              label={act.label}
              selected={act.action === "trust"}
              disabled={busy}
              onPress={() => decide(file, act.action)}
            />
          </View>
        ) : null}
      </View>
    );
  });
}
