import { createFileRoute, redirect } from "@tanstack/react-router";

import { openOnboarding } from "../backplane/onboarding/state";

/** Opens setup over the app, where it was left. */
export const Route = createFileRoute("/welcome")({
  beforeLoad: () => {
    void openOnboarding({ action: "ob-open", value: "resume" });
    throw redirect({ to: "/", replace: true });
  },
});
