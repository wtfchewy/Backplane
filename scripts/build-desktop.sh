#!/usr/bin/env bash
# Builds the desktop app (ui/apps/desktop, Electron) and puts it into a package folder beside the hub it opens, under the name backplane-gpui
# (ui/apps/desktop/scripts/package.mjs says what goes where). Needs node and pnpm, as scripts/build-ui.sh does.
#   scripts/build-desktop.sh PKG_DIR VERSION [PLATFORM ARCH]      PLATFORM: darwin | linux | win32, ARCH: arm64 | x64 (default: this machine's)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "${1:?package dir}"; out=$(cd "$1" && pwd); shift
! command -v cygpath >/dev/null || out=$(cygpath -m "$out")
cd "$ROOT/ui"
[ -d node_modules ] || pnpm install --frozen-lockfile
cd apps/desktop
npx vp pack
node scripts/package.mjs "$out" "$@"
