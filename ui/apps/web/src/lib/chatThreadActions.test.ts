import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { CREW_PROJECT_ID } from "@t3tools/backplane/crew";
import { resolveThreadActionProjectRef } from "./chatThreadActions";

const environmentId = EnvironmentId.make("env");
const of = (id: string) => ({ environmentId, projectId: ProjectId.make(id) });
const context = {
  activeDraftThread: null,
  activeThread: undefined,
  defaultProjectRef: of("recent"),
  handleNewThread: () => Promise.resolve(),
};

it("starts a thread in the open thread's project, and never in the crew's", () => {
  expect(resolveThreadActionProjectRef({ ...context, activeThread: of("board") })).toEqual(
    of("board"),
  );
  expect(resolveThreadActionProjectRef({ ...context, activeThread: of(CREW_PROJECT_ID) })).toEqual(
    of("recent"),
  );
  expect(
    resolveThreadActionProjectRef({ ...context, activeDraftThread: of(CREW_PROJECT_ID) }),
  ).toEqual(of("recent"));
});
