/** Who is in a room. */
import { type EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useSyncExternalStore } from "react";

import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import { CatAvatar } from "./CatAvatar";
import { currentCrew, roomOfThread, watchCrew } from "@t3tools/backplane/crew";

export function RoomSection(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: string;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const crew = useSyncExternalStore(watchCrew, currentCrew);
  const room = crew.rooms.find(({ id }) => id === roomOfThread(props.thread));
  const members = room?.members.flatMap((id) => crew.bots.find((bot) => bot.id === id) ?? []) ?? [];
  if (members.length === 0) return null;
  return (
    <ThreadDetailsSection headingId="thread-details-room-heading" title={gt`In this room`}>
      <ul>
        {members.map((bot) => (
          <li key={bot.id}>
            <button
              type="button"
              className="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left outline-none hover:bg-black/[0.035] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:hover:bg-white/[0.08]"
              onClick={() =>
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: {
                    environmentId: props.environmentId,
                    threadId: ThreadId.make(bot.thread),
                  },
                })
              }
            >
              <CatAvatar look={bot.look} color={bot.color} />
              <span className="min-w-0 truncate font-medium text-[13px] text-foreground/80">
                {bot.name}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </ThreadDetailsSection>
  );
}
