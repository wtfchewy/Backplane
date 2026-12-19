import "vite-plus/test/config";
import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: [
      "dist",
      "node_modules",
      "pnpm-lock.yaml",
      "**/routeTree.gen.ts",
      "apps/web/src/i18n/translations/**",
    ],
    sortPackageJson: {},
  },
  lint: {
    ignorePatterns: ["dist", "node_modules", "**/routeTree.gen.ts"],
    options: { typeAware: true, typeCheck: true },
  },
});
