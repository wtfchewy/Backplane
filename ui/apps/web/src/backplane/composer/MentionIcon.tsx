import { BotIcon, CircuitBoardIcon, HashIcon, MonitorIcon, SparklesIcon } from "lucide-react";

import type { HubMention, MentionSigil } from "./useHubMentions";

const ICONS: Record<MentionSigil, typeof BotIcon> = {
  "@": BotIcon,
  "#": HashIcon,
  "%": CircuitBoardIcon,
  "&": SparklesIcon,
  "~": MonitorIcon,
};

export function MentionIcon({ mention }: { readonly mention: HubMention }) {
  const Icon = ICONS[mention.sigil];
  return <Icon aria-hidden="true" className="size-4 shrink-0 text-secondary-label" />;
}
