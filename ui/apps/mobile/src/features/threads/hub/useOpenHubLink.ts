/** What a `backplane://` link in a message opens. The hub decides; this goes there. */
import { useNavigation } from "@react-navigation/native";
import { liveHub } from "@t3tools/backplane/connection";
import { roomThreadId } from "@t3tools/backplane/crew";
import { resolveLink } from "@t3tools/backplane/links";
import { reason } from "@t3tools/backplane/rpc";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";

import * as Dialog from "../../../components/ui/Dialog";
import { fileRoutePathSegments } from "../../files/filePath";
import { hubPageId } from "../../settings/hub/hubPages";
import { useOpenThreadLink } from "../useOpenThreadLink";

export function useOpenHubLink(environmentId: EnvironmentId, thread: string) {
  const gt = useGT();
  const navigation = useNavigation();
  const openLinkedThread = useOpenThreadLink(environmentId);
  /** `from` is the thread the link was written in, when it is not the one on screen. */
  return (url: string, from = thread): void => {
    const hub = liveHub(environmentId);
    if (!hub) return;
    const refuse = (why: string) => Dialog.alert(gt`This link does not open`, why);
    const openThread = (id: string) =>
      openLinkedThread({ environmentId, threadId: ThreadId.make(id) });
    void resolveLink(hub, url, from).then(
      (found) => {
        switch (found.kind) {
          case "thread":
            return found.thread && openThread(found.thread);
          case "room":
            return found.room && openThread(roomThreadId(found.room));
          case "settings":
            return navigation.navigate("SettingsHubPage", {
              environmentId,
              page: hubPageId(found.page ?? ""),
            });
          case "file": {
            const on = found.thread || from;
            if (!on || !found.path) return refuse(found.note ?? "");
            return navigation.navigate("ThreadFile", {
              environmentId,
              threadId: on,
              path: fileRoutePathSegments(found.path),
              ...(found.line ? { line: String(found.line) } : {}),
            });
          }
          default:
            return refuse(found.note ?? "");
        }
      },
      (error: unknown) => refuse(reason(error)),
    );
  };
}
