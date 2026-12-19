export function isPdfPreviewUri(uri: string): boolean {
  try {
    return /\.pdf$/i.test(new URL(uri).pathname);
  } catch {
    return false;
  }
}
