import * as Dialog from "../components/ui/Dialog";
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { useMessages, msg, type M } from "gt-react-native";
import { Atom } from "effect/reactivity";

import { useConnectionController } from "../features/connection/useConnectionController";
import { useRetryEnvironment } from "../features/connection/useRetryEnvironment";
import { environmentPresentations } from "./presentation";
import { useWorkspaceConnectionState, useWorkspaceEnvironments } from "./workspace";
import type { SavedRemoteConnection } from "../lib/connection";
import { appAtomRegistry } from "./atom-registry";
import type { ConnectedEnvironmentSummary, EnvironmentRuntimeState } from "./remote-runtime-types";
import { environmentSession } from "./session";
import { environmentCatalog } from "../connection/catalog";
import {
  createRemoteEnvironmentProjectionAtoms,
  createSavedEnvironmentLabelsAtom,
} from "./remote-environment-projections";
import { serverEnvironment } from "./server";

type PendingConnectionError = string | { readonly resolve: (m: M) => string } | null;
const pendingConnectionErrorAtom = Atom.make<PendingConnectionError>(null).pipe(
  Atom.keepAlive,
  Atom.withLabel("mobile:pending-connection-error"),
);

export function setPendingConnectionError(message: PendingConnectionError): void {
  appAtomRegistry.set(pendingConnectionErrorAtom, message);
}

const remoteEnvironmentProjections = createRemoteEnvironmentProjectionAtoms({
  presentationAtom: environmentPresentations.presentationAtom,
  preparedConnectionAtom: environmentSession.preparedConnectionValueAtom,
  serverConfigAtom: serverEnvironment.configValueAtom,
});

export const environmentConnectedAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make(
    (get) =>
      get(remoteEnvironmentProjections.runtimeStateAtom(environmentId))?.connectionState ===
      "connected",
  ).pipe(Atom.withLabel(`mobile:environment-connected:${environmentId}`)),
);

const EMPTY_SAVED_CONNECTION_ATOM = Atom.make<SavedRemoteConnection | null>(null).pipe(
  Atom.withLabel("mobile:saved-connection:empty"),
);

const EMPTY_RUNTIME_STATE_ATOM = Atom.make<EnvironmentRuntimeState | null>(null).pipe(
  Atom.withLabel("mobile:environment-runtime-state:empty"),
);

export const savedEnvironmentLabelsAtom = createSavedEnvironmentLabelsAtom(
  environmentCatalog.catalogValueAtom,
);

export function useSavedEnvironmentLabels(): ReadonlyMap<EnvironmentId, string> {
  return useAtomValue(savedEnvironmentLabelsAtom);
}

export const savedConnectionsByIdAtom = Atom.make((get) => {
  const catalog = get(environmentCatalog.catalogValueAtom);
  return Object.fromEntries(
    [...catalog.entries.keys()].flatMap((environmentId) => {
      const connection = get(remoteEnvironmentProjections.savedConnectionAtom(environmentId));
      return connection === null ? [] : [[environmentId, connection]];
    }),
  ) as Record<EnvironmentId, SavedRemoteConnection>;
}).pipe(Atom.withLabel("mobile:saved-connections-by-id"));

export function useSavedRemoteConnections() {
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  const savedConnectionsById = useAtomValue(savedConnectionsByIdAtom);

  return {
    isLoadingSavedConnection: !catalog.isReady,
    savedConnectionsById,
  };
}

export function useSavedRemoteConnection(
  environmentId: EnvironmentId | null,
): SavedRemoteConnection | null {
  return useAtomValue(
    environmentId === null
      ? EMPTY_SAVED_CONNECTION_ATOM
      : remoteEnvironmentProjections.savedConnectionAtom(environmentId),
  );
}

export function useRemoteEnvironmentRuntime(
  environmentId: EnvironmentId | null,
): EnvironmentRuntimeState | null {
  return useAtomValue(
    environmentId === null
      ? EMPTY_RUNTIME_STATE_ATOM
      : remoteEnvironmentProjections.runtimeStateAtom(environmentId),
  );
}

export function useRemoteConnectionStatus() {
  const state = useWorkspaceConnectionState();
  const connectedEnvironments: ReadonlyArray<ConnectedEnvironmentSummary> =
    useWorkspaceEnvironments();
  const pending = useAtomValue(pendingConnectionErrorAtom);
  const m = useMessages();
  const pendingConnectionError = typeof pending === "string" ? pending : pending?.resolve(m);

  return {
    connectedEnvironments,
    connectionState: state.connectionState,
    connectionError: pendingConnectionError ?? state.connectionError,
  };
}

export function useRemoteConnections() {
  const m = useMessages();
  const controller = useConnectionController();
  const connectedEnvironments = useWorkspaceEnvironments();

  const onReconnectEnvironment = useRetryEnvironment();
  const onSetEnvironmentEnabled = (environmentId: EnvironmentId, enabled: boolean) =>
    controller.setEnvironmentEnabled(environmentId, enabled);
  const onSetEnvironmentPinned = (environmentId: EnvironmentId, pinned: boolean) =>
    controller.setEnvironmentPinned(environmentId, pinned);
  const onUpdateEnvironment = (
    environmentId: EnvironmentId,
    updates: { readonly displayUrl: string },
  ) => controller.updateEnvironment(environmentId, updates);

  const onRemoveEnvironmentPress = (environmentId: EnvironmentId) => {
    const environment = connectedEnvironments.find(
      (candidate) => candidate.environmentId === environmentId,
    );
    if (!environment) {
      return;
    }
    const remove = {
      text: m(msg("Remove")),
      style: "destructive",
      onPress: () => {
        void controller.removeEnvironment(environmentId);
      },
    } as const;
    Dialog.alert(
      m(msg("Remove from this device?")),
      m(
        msg`Forget ${{ name: environment.environmentLabel }} and its cached threads on this device. Switch it off instead to keep it saved.`,
      ),
      [{ text: m(msg("Cancel")), style: "cancel" }, remove],
    );
  };

  return {
    connectedEnvironments,
    onReconnectEnvironment,
    onSetEnvironmentEnabled,
    onSetEnvironmentPinned,
    onUpdateEnvironment,
    onRemoveEnvironmentPress,
  };
}
