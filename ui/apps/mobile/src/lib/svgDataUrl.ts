export const INLINE_SVG_DATA_URL = /^data:image\/svg\+xml(?=[;,])[^,]*,/i;
export const SVG_BASE64_MARKER = /;base64[\t\n\f\r ]*$/i;

export function decodeDataUriComponent(content: string): string {
  const codePointEscapes =
    /%[0-7][0-9a-f]|%[cd][0-9a-f]%[89ab][0-9a-f]|%e[0-9a-f](?:%[89ab][0-9a-f]){2}|%f[0-4](?:%[89ab][0-9a-f]){3}/gi;
  return content.replace(codePointEscapes, (escapes) => {
    try {
      return decodeURIComponent(escapes);
    } catch {
      return escapes;
    }
  });
}
