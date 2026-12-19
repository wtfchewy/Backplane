import { expect, it } from "vite-plus/test";

import { releaseFiles } from "./report.ts";

it("lists a release's drawings by title, then its other files", () => {
  const files = releaseFiles({
    tag: "v1",
    dir: "/p/.backplane/releases/v1",
    manifest: {
      files: ["gerbers/a.gbr", "drawings/a-drill.pdf"],
      drawings: [{ title: "Drill drawing", file: "drawings/a-drill.pdf" }],
    },
  });
  expect(files).toEqual([
    { title: "Drill drawing", path: "/p/.backplane/releases/v1/drawings/a-drill.pdf" },
    { title: "gerbers/a.gbr", path: "/p/.backplane/releases/v1/gerbers/a.gbr" },
  ]);
  expect(releaseFiles({ tag: "v1", dir: "/d", manifest: null })).toEqual([]);
});
