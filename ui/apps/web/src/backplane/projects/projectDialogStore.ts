import { create } from "zustand";

/** The project whose name, icon and colour are being changed, if any. */
export const useProjectDialog = create<{ readonly projectId: string | null }>(() => ({
  projectId: null,
}));

export const openProjectDialog = (projectId: string): void =>
  useProjectDialog.setState({ projectId });
export const closeProjectDialog = (): void => useProjectDialog.setState({ projectId: null });
