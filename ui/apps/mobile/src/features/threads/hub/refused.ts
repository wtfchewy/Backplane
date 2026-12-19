import { reason } from "@t3tools/backplane/rpc";

import * as Dialog from "../../../components/ui/Dialog";

/** Says why the hub refused what a button asked for. */
export const showRefusal = (title: string) => (error: unknown) =>
  Dialog.alert(title, reason(error));
