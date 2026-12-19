import { expect, it } from "vite-plus/test";

import { isPdfPreviewUri } from "./pdfPreview";

it("recognizes signed PDF links with queries and page fragments", () => {
  expect(isPdfPreviewUri("https://environment.test/api/assets/token/Syllabus.PDF?x=1#page=8")).toBe(
    true,
  );
  expect(isPdfPreviewUri("file:///local/document.pdf")).toBe(true);
  expect(isPdfPreviewUri("https://environment.test/index.html?file=syllabus.pdf")).toBe(false);
  expect(isPdfPreviewUri("invalid")).toBe(false);
});
