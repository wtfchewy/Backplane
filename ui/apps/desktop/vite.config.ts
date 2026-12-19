import "vite-plus/test/config";
import * as FS from "node:fs";
import * as Path from "node:path";

import { defineConfig } from "vite-plus";

const external = (id: string) => id === "electron" || id.startsWith("electron/");

/** The page shown while there is no hub to show; its script is the preload. */
const copyStartPage = () => {
  FS.copyFileSync(
    Path.join(import.meta.dirname, "src/start.html"),
    Path.join(import.meta.dirname, "dist-electron/start.html"),
  );
};

const shared = {
  format: "cjs",
  outDir: "dist-electron",
  dts: false,
  sourcemap: true,
  outExtensions: () => ({ js: ".cjs" }),
  outputOptions: { codeSplitting: false },
  deps: {
    alwaysBundle: (id: string) => !id.startsWith("node:") && !external(id),
    neverBundle: external,
    onlyBundle: false,
  },
} as const;

export default defineConfig({
  pack: [
    {
      ...shared,
      entry: ["src/main.ts"],
      clean: true,
      // Only a few names come from contracts; its re-exports must not all load at start.
      inputOptions: {
        treeshake: {
          moduleSideEffects: [
            { test: /[\\/]packages[\\/]contracts[\\/]src[\\/][^\\/]+\.ts$/u, sideEffects: false },
          ],
        },
      },
      onSuccess: copyStartPage,
    },
    // A sandboxed preload cannot load a second file.
    { ...shared, entry: ["src/preload.ts"], clean: false },
  ],
  test: {
    testTimeout: 15_000,
  },
});
