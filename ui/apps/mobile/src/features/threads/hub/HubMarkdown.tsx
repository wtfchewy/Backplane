/** The hub's own words in Markdown: a card, a side answer, a subagent's step. */
import { isHubLink } from "@t3tools/backplane/links";
import type { EnvironmentId } from "@t3tools/contracts";

import { tryOpenWebLink } from "../../../lib/openExternalUrl";
import { SelectableMarkdownText } from "../../../native/SelectableMarkdownText";
import { useMarkdownPreviewStyles } from "../../files/FileMarkdownPreview";
import { useOpenHubLink } from "./useOpenHubLink";

export function HubMarkdown(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
  readonly text: string;
}) {
  const styles = useMarkdownPreviewStyles();
  const open = useOpenHubLink(props.environmentId, props.thread);
  return (
    <SelectableMarkdownText
      markdown={props.text}
      textStyle={styles.nativeTextStyle}
      onLinkPress={(href) => {
        if (isHubLink(href)) open(href);
        else void tryOpenWebLink(href, "external-link");
      }}
    />
  );
}
