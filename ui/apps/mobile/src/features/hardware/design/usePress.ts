import { reason } from "@t3tools/backplane/rpc";
import { useState } from "react";

/** One button's call at a time, and what came of it. */
export function usePress() {
  const [state, setState] = useState<{
    readonly busy: boolean;
    readonly text: string | null;
    readonly failed: boolean;
  }>({ busy: false, text: null, failed: false });
  const press = (call: () => Promise<string | null>) => {
    setState({ busy: true, text: null, failed: false });
    void call().then(
      (text) => setState({ busy: false, text, failed: false }),
      (error: unknown) => setState({ busy: false, text: reason(error), failed: true }),
    );
  };
  return { ...state, press };
}
