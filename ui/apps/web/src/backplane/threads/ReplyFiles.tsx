/** The files a reply offers that do not open in the app, to save a copy of. */
import { useGT } from "gt-react";
import { DownloadIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { filePathOf } from "@t3tools/backplane/attachments";
import { useHubEntry } from "./useHubEntry";

export function ReplyFiles(props: { readonly thread: string; readonly message: string }) {
  const gt = useGT();
  const entry = useHubEntry(props.thread, props.message);
  const files = (entry?.files ?? []).filter(({ open }) => open === "download");
  if (files.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {files.map((file) => (
        <Button
          key={file.path}
          size="xs"
          variant="outline"
          className="max-w-72 min-w-0"
          title={file.path}
          aria-label={gt`Download ${{ name: file.name }}`}
          render={<a href={filePathOf(file.path)} download={file.name} />}
        >
          <DownloadIcon />
          <span className="truncate">{file.name}</span>
        </Button>
      ))}
    </div>
  );
}
