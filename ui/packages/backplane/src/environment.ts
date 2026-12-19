/** How the hub describes itself to the UI: who it is, what it can do, and its configuration. */
import {
  AuthAdministrativeClientScopes,
  EnvironmentId,
  PROVIDER_SEND_TURN_MAX_DIRECT_FILE_BYTES,
  type ExecutionEnvironmentDescriptor,
  type ServerAuthDescriptor,
  type ResolvedKeybindingsConfig,
  type ServerConfig,
  type ServerProvider,
  type ServerSettings,
} from "@t3tools/contracts";

import { CHATS_PROJECT } from "./crew.ts";
import { hubIsOnThisDevice } from "./host.ts";
import type { HubHello } from "./hub.ts";

/** The orchestration protocol the UI's schemas describe. */
const ORCHESTRATION_PROTOCOL_VERSION = 2;

export const authDescriptor: ServerAuthDescriptor = {
  policy: "remote-reachable",
  bootstrapMethods: [],
  sessionMethods: ["browser-session-cookie"],
  sessionCookieName: "__Host-bp_web",
};

export const grantedScopes = [...AuthAdministrativeClientScopes];

const PLATFORMS: Readonly<Record<string, ExecutionEnvironmentDescriptor["platform"]["os"]>> = {
  macos: "darwin",
  windows: "windows",
};

/** What a hub says of itself without a credential too (`/hello`), so that a phone can pair. */
export type HubIdentity = Pick<HubHello, "id" | "name" | "version" | "os">;

export function descriptorOf(hello: HubIdentity): ExecutionEnvironmentDescriptor {
  return {
    environmentId: EnvironmentId.make(hello.id || "backplane"),
    label: hello.name.replace(/\.local$/u, "") || "Backplane",
    platform: {
      os: PLATFORMS[hello.os ?? ""] ?? "linux",
      arch: "other",
      // A Linux hub is as often a rack as a desk, so it keeps the server's picture.
      ...(PLATFORMS[hello.os ?? ""] ? { machine: "desktop" as const } : {}),
    },
    serverVersion: hello.version,
    orchestrationProtocolVersion: ORCHESTRATION_PROTOCOL_VERSION,
    capabilities: {
      repositoryIdentity: true,
      connectionProbe: true,
      threadSettlement: true,
      threadPinning: true,
      threadSnooze: true,
      threadTitleRegeneration: true,
      threadStop: true,
      threadVisitedTracking: true,
      threadWorkspaceMoves: true,
      attachmentUploads: true,
      modelCatalogRefresh: true,
      // The hub has its own limit (Settings, Files) and says so when a file is over it.
      fileAttachments: { maxUploadBytes: PROVIDER_SEND_TURN_MAX_DIRECT_FILE_BYTES },
    },
  };
}

export function serverConfigOf(
  hello: HubHello,
  providers: ReadonlyArray<ServerProvider>,
  settings: ServerSettings,
  keybindings: ResolvedKeybindingsConfig,
): ServerConfig {
  return {
    environment: descriptorOf(hello),
    auth: authDescriptor,
    cwd: "/",
    hostname: hello.name,
    keybindingsConfigPath: "backplane",
    keybindings,
    issues: [],
    providers,
    // The hub opens folders on its own machine, so only a browser there is offered it.
    availableEditors: hubIsOnThisDevice() ? ["file-manager"] : [],
    shellRevealInFileManager: hubIsOnThisDevice(),
    scratchWorkspaceRoot: CHATS_PROJECT.root,
    observability: {
      logsDirectoryPath: "backplane",
      localTracingEnabled: false,
      otlpTracesEnabled: false,
      otlpMetricsEnabled: false,
      otlpLogsEnabled: false,
    },
    settings,
    shellResumeCompletionMarker: true,
    threadResumeCompletionMarker: true,
    threadFind: true,
    serverTime: new Date().toISOString(),
  };
}
