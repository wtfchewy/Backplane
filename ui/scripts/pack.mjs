// Packs apps/web/dist into one file the hub carries inside its program (native/host/src/net/webapp.rs reads it):
//   "BPUI1\n", the index's length (u32, little endian), the index (JSON), then every file's bytes one after another.
// The index: { scripts: the hashes of the page's inline scripts, for its Content-Security-Policy,
//              files: { "/path": [mime, start, length, gzipped 0|1] } }.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const UI = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(UI, "apps/web/dist");
const OUT = join(UI, "dist/app.pack");

const MIME = {
  ".bcmap": "application/octet-stream",
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "application/javascript",
  ".json": "application/json",
  ".mjs": "application/javascript",
  ".mp3": "audio/mpeg",
  ".pfb": "application/octet-stream",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".zst": "application/octet-stream",
};

const files = {};
const bodies = [];
let at = 0;
for (const entry of readdirSync(DIST, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const full = join(entry.parentPath, entry.name);
  const path = `/${relative(DIST, full).split(sep).join("/")}`;
  // Source maps stay with the build; dot folders hold the bundler's own manifest; an e-book's frame has no reader here.
  if (path.endsWith(".map") || path.startsWith("/.") || path === "/epub-preview.html") continue;
  const bytes = readFileSync(full);
  const small = gzipSync(bytes, { level: 9 });
  const gzipped = small.length < bytes.length * 0.95;
  const body = gzipped ? small : bytes;
  files[path] = [
    MIME[extname(path)] ?? "application/octet-stream",
    at,
    body.length,
    gzipped ? 1 : 0,
  ];
  bodies.push(body);
  at += body.length;
}

const page = readFileSync(join(DIST, "index.html"), "utf8");
const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  ([, text]) => `sha256-${createHash("sha256").update(text).digest("base64")}`,
);

const index = Buffer.from(JSON.stringify({ scripts, files }));
const length = Buffer.alloc(4);
length.writeUInt32LE(index.length);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.concat([Buffer.from("BPUI1\n"), length, index, ...bodies]));
console.log(`${OUT}: ${Object.keys(files).length} files, ${(at / 1048576).toFixed(1)} MB`);
