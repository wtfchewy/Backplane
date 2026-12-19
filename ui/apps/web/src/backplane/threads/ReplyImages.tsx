/** The pictures an agent's reply names by path, under its text. */
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import type { ExpandedImagePreview } from "~/components/chat/ExpandedImagePreview";
import { AttachmentImage } from "~/components/media/AttachmentImage";

import { useLiveHub } from "../viewers/useHardwareViews";
import { undrawnImages } from "@t3tools/backplane/entries";
import { useHubEntry } from "./useHubEntry";

interface Picture {
  readonly path: string;
  readonly name: string;
  readonly src: string;
  readonly mimeType: string;
}

const nameOf = (path: string) => path.split("/").at(-1) || path;

/** The hub's copy of each picture as it was when the reply was written. */
function usePictures(message: string, paths: ReadonlyArray<string>): ReadonlyArray<Picture> {
  const hub = useLiveHub();
  const [pictures, setPictures] = useState<ReadonlyArray<Picture>>([]);
  const key = JSON.stringify(paths);
  useEffect(() => {
    const wanted = JSON.parse(key) as ReadonlyArray<string>;
    if (!hub || wanted.length === 0) return;
    let gone = false;
    const reads = wanted.map((path) =>
      hub
        .call<{ readonly blob: string; readonly mime: string }>("message.image", {
          entry: message,
          path,
          metaOnly: true,
        })
        .then(({ blob, mime }) => ({ path, name: nameOf(path), src: blob, mimeType: mime }))
        // A picture that was never made, or is gone, is left as its path in the text.
        .catch(() => null),
    );
    void Promise.all(reads).then((read) => {
      if (!gone) setPictures(read.filter((picture) => picture !== null));
    });
    return () => {
      gone = true;
    };
  }, [hub, key, message]);
  return pictures;
}

export function ReplyImages(props: {
  readonly thread: string;
  readonly message: string;
  readonly onExpand: (preview: ExpandedImagePreview) => void;
}) {
  const gt = useGT();
  const entry = useHubEntry(props.thread, props.message);
  const pictures = usePictures(props.message, undrawnImages(entry));
  if (pictures.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {pictures.map((picture, index) => (
        <button
          key={picture.path}
          type="button"
          className="cursor-zoom-in overflow-hidden rounded-lg border border-border/80"
          aria-label={gt`Preview ${{ label: picture.name }}`}
          onClick={() =>
            props.onExpand({
              index,
              images: pictures.map(({ name, src, mimeType }) => ({ name, src, mimeType })),
            })
          }
        >
          <AttachmentImage
            name={picture.name}
            mimeType={picture.mimeType}
            src={picture.src}
            alt={picture.name}
            decoding="async"
            loading="lazy"
            className="block h-48 w-auto min-w-24 max-w-full object-contain"
          />
        </button>
      ))}
    </div>
  );
}
