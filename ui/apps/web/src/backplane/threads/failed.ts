import { toastManager } from "~/components/ui/toast";
import { reason } from "@t3tools/backplane/rpc";

/** Says why the hub refused what a button asked for. */
export const showRefusal = (title: string) => (error: unknown) => {
  toastManager.add({ type: "error", title, description: reason(error) });
};
