import { describe, expect, it } from "vite-plus/test";

import { updateButton } from "./update.ts";

const update = (state: string, version = "0.18.0") => ({
  version,
  current: "0.17.1",
  state,
  line: "",
});

describe("updateButton", () => {
  it("is hidden when nothing is available", () => {
    expect(updateButton(null)).toBeNull();
    expect(updateButton(update("idle", ""))).toBeNull();
    expect(updateButton(update("updated", "0.17.1"))).toBeNull();
    expect(updateButton(update("package"))).toBeNull();
  });

  it("installs a found version, and goes ahead of running turns once downloaded", () => {
    expect(updateButton(update("idle"))?.press).toBe("app.update");
    expect(updateButton(update("failed"))?.press).toBe("app.update");
    expect(updateButton(update("waiting"))?.press).toBe("update.now");
  });

  it("cannot be pressed while the hub is installing", () => {
    expect(updateButton(update("downloading"))).toEqual({ icon: "downloading", press: null });
    expect(updateButton(update("restarting"))?.press).toBeNull();
  });
});
