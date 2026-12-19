/** Runs the app from this checkout: `pnpm start` builds it first. */
import * as ChildProcess from "node:child_process";
import * as Path from "node:path";

import { ensureElectronRuntime } from "./ensure-electron-runtime.mjs";

const root = Path.join(import.meta.dirname, "..");
const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
const child = ChildProcess.spawn(ensureElectronRuntime(), [root, ...process.argv.slice(2)], {
  env,
  stdio: "inherit",
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
