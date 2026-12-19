import type { Plugin } from "vite-plus";

/**
 * What Backplane leaves out of T3 Code's web build, so the hub can carry the rest inside its own program. Done here rather than by
 * editing the components: a module is answered with a small one in its place.
 */
const LEFT_OUT: ReadonlyArray<readonly [pattern: RegExp, put: string]> = [
  // Word and PowerPoint previews and e-books: their engines and fonts are most of the build. Spreadsheets (a BOM) and PDFs stay.
  [/(?:^|\/)office\/(?:WordDocument|Presentation)$/, "\0backplane:no-preview"],
  // T3 Code's hosted sign-in: a Backplane hub pairs its own browsers.
  [/(?:^|\/)clerk\/(?:Electron|Browser)ManagedAuthShell$/, "\0backplane:no-sign-in"],
  // The phones drawn around a device's screen.
  [/\.glb\?url$/, "\0backplane:no-file"],
  // Chinese, Japanese and Korean faces for office files: the sheet falls back to the system's.
  [/^@betteroffice\/fonts-cjk$/, "\0backplane:no-fonts"],
];

const PUT: Readonly<Record<string, string>> = {
  // The viewers report a failure through `onError`, and the pane then says there is no preview for this file.
  "\0backplane:no-preview": `import { useEffect } from "react";
export default function NoPreview({ onError }) {
  useEffect(() => { onError(new Error("This kind of file has no preview here.")); }, [onError]);
  return null;
}`,
  "\0backplane:no-sign-in": `export default function NoSignIn({ children }) { return children; }`,
  "\0backplane:no-file": `export default "";`,
  "\0backplane:no-fonts": `export const CJK_FONT_ASSET_URLS = {};`,
};

export function backplaneTrimPlugin(): Plugin {
  return {
    name: "backplane:trim",
    apply: "build",
    enforce: "pre",
    resolveId(source) {
      return LEFT_OUT.find(([pattern]) => pattern.test(source))?.[1];
    },
    load(id) {
      return PUT[id];
    },
  };
}
