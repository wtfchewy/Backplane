import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { createFileRoute } from "@tanstack/react-router";

import { NoSuchProject, ProjectPage } from "../backplane/projects/ProjectPage";
import { useAllEnvironmentShellsBootstrapped, useProject } from "../state/entities";

function ProjectRoute() {
  const params = Route.useParams();
  const project = useProject(
    scopeProjectRef(EnvironmentId.make(params.environmentId), ProjectId.make(params.projectId)),
  );
  const loaded = useAllEnvironmentShellsBootstrapped();
  if (project) return <ProjectPage key={project.id} project={project} />;
  return loaded ? <NoSuchProject /> : null;
}

export const Route = createFileRoute("/_chat/projects/$environmentId/$projectId")({
  component: ProjectRoute,
});
