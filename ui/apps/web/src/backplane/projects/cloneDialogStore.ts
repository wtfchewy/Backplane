import { create } from "zustand";

export interface CloneRequest {
  readonly repo: string;
  /** Put into the new project's first draft. */
  readonly firstMessage: string;
}

const NOTHING: CloneRequest = { repo: "", firstMessage: "" };

export const useCloneDialog = create<{ readonly open: boolean; readonly request: CloneRequest }>()(
  () => ({ open: false, request: NOTHING }),
);

export const openCloneDialog = (request: CloneRequest = NOTHING) =>
  useCloneDialog.setState({ open: true, request });
export const closeCloneDialog = () => useCloneDialog.setState({ open: false });
