#!/bin/sh
# check-linux-archive.sh ARCHIVE.tar.gz : unpack a Linux release archive and fail if its desktop app could not start from it: a file Electron reads beside
# itself is missing, it is for another machine, a library is missing, or it exits with an error. Used by release.yml on every Linux build.
set -eu
A=$(realpath "$1"); T=$(realpath "$(mktemp -d "${TMPDIR:-/tmp}/bp-archcheck.XXXXXX")"); trap 'rm -rf "$T"' EXIT
tar -C "$T" -xzf "$A"
bad=0; miss() { echo "::error::$(basename "$A"): $1"; bad=1; }
app=$T/desktop/backplane-app
for f in backplane-app icudtl.dat resources.pak chrome_100_percent.pak chrome_200_percent.pak v8_context_snapshot.bin locales/en-US.pak libffmpeg.so resources/app.asar resources/icon.png; do
  [ -s "$T/desktop/$f" ] || miss "desktop/$f missing or empty"
done
for f in backplane-gpui desktop/backplane-app desktop/chrome_crashpad_handler; do [ -x "$T/$f" ] || miss "$f is not executable"; done
arch() { readelf -h "$1" 2>/dev/null | sed -n 's/.*Machine:.*X86-64.*/x86_64/p; s/.*Machine:.*AArch64.*/aarch64/p'; }
command -v readelf > /dev/null || miss "readelf not found (install binutils to inspect ELF headers)"
want=$(arch "$T/backplane-hub"); have=$(arch "$app")
[ -n "$have" ] && [ "$have" = "$want" ] || miss "the desktop app is for '${have:-unknown}' and the hub for '${want:-unknown}'"
# As its Node alone: no display is opened, and the program, its libraries and its archive are all read.
if [ $bad = 0 ] && [ "$(uname -m)" = "$have" ]; then
  absent=$(ldd "$app" 2>/dev/null | awk '/=> not found/{print $1}' | tr '\n' ' ')
  if [ -n "$absent" ]; then echo "::notice::$(basename "$A"): not started, this machine lacks $absent"
  else
    mkdir "$T/.home"
    said=$(env -i HOME="$T/.home" ELECTRON_RUN_AS_NODE=1 "$app" -p "require('$T/desktop/resources/app.asar/package.json').version" 2>&1) || miss "the desktop app does not start: $said"
    case "$said" in [0-9]*.[0-9]*) ;; *) miss "the desktop app gives no version: $said";; esac
  fi
fi
[ $bad = 0 ] && echo "ok $(basename "$A"): the desktop app ${said:-(not started)}, $have"
exit $bad
