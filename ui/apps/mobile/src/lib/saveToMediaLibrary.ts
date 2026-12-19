import { requireNativeModule } from "expo";

const LIBRARY_IMAGE_MIME_TYPE = /^image\/(png|jpe?g|gif|webp|heic|heif)$/i;
// Photos only takes the containers AVFoundation reads.
const LIBRARY_VIDEO_MIME_TYPE = /^video\/(mp4|quicktime|x-m4v)$/i;

// MIME types are case-insensitive; the native modules pick video or image by prefix.
function baseMimeType(mimeType: string): string {
  return mimeType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
}

export function mediaLibraryKind(mimeType: string): "image" | "video" | null {
  const type = baseMimeType(mimeType);
  if (LIBRARY_IMAGE_MIME_TYPE.test(type)) return "image";
  if (LIBRARY_VIDEO_MIME_TYPE.test(type)) return "video";
  return null;
}

/** Adds a local image or video to Photos. */
export function saveToMediaLibrary(uri: string, mimeType: string, name: string): Promise<void> {
  return requireNativeModule<{
    saveToMediaLibrary(uri: string, mimeType: string, name: string): Promise<void>;
  }>("T3NativeControls").saveToMediaLibrary(uri, baseMimeType(mimeType), name);
}
