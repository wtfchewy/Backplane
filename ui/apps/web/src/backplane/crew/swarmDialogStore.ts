import { create } from "zustand";

type SwarmDialog =
  /** A new swarm, on this project or on one picked in the dialog. */
  | { readonly kind: "new"; readonly project: string | null }
  /** One more member of a swarm. */
  | { readonly kind: "add"; readonly room: string };

export const useSwarmDialog = create<{ readonly open: SwarmDialog | null }>(() => ({ open: null }));

export const openNewSwarm = (project: string | null): void =>
  useSwarmDialog.setState({ open: { kind: "new", project } });
export const openAddMember = (room: string): void =>
  useSwarmDialog.setState({ open: { kind: "add", room } });
export const closeSwarmDialog = (): void => useSwarmDialog.setState({ open: null });
