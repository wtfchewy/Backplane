#!/usr/bin/env bash
# Builds the app (ui/, React) and packs it into ui/dist/app.pack, which `cargo build` of native/host puts inside the hub (build.rs, net/webapp.rs).
# Needs node and pnpm (ui/package.json names the versions). A hub built without the pack serves the old browser client.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/ui"
[ -d node_modules ] || pnpm install --frozen-lockfile
(cd apps/web && BACKPLANE_WEB_SOURCEMAP=0 npx vp build)
node scripts/pack.mjs
