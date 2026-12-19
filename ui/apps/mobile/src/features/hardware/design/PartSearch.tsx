/** The fab's catalogue, and the parts it says can stand in for a line's. */
import {
  catalogQueryOf,
  dollars,
  fabNumberOf,
  searchPackageOf,
  shortCount,
  type BomLine,
  type FabPart,
} from "@t3tools/backplane/hardware/model";
import type { HubConnection } from "@t3tools/backplane/hub";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { ListToggleRow } from "../../../components/ui/ListToggleRow";
import { PanelWaiting, PressNote } from "./parts";
import { usePress } from "./usePress";

const SEARCH_TIMEOUT_MS = 120_000;
const SEARCH_LIMIT = 20;
/** A part with fewer left than this is as good as gone by the time a board is ordered. */
const MIN_STOCK = 10;

export function PartSearch(props: {
  readonly hub: HubConnection;
  readonly line: BomLine;
  readonly project: string;
  readonly boards: number;
  readonly busy: boolean;
  readonly onTake: (part: FabPart) => void;
}) {
  const gt = useGT();
  const { hub, line, project } = props;
  const { busy, text, failed, press } = usePress();
  const packageName = searchPackageOf(line.footprint);
  const [query, setQuery] = useState(catalogQueryOf(line));
  const [samePackage, setSamePackage] = useState(packageName !== "");
  const [noFee, setNoFee] = useState(false);
  const [parts, setParts] = useState<ReadonlyArray<FabPart> | null>(null);
  const need = line.stock?.need ?? line.qty * props.boards;
  const number = fabNumberOf(line);
  const read = (call: () => Promise<ReadonlyArray<FabPart> | undefined>) => {
    setParts(null);
    press(async () => {
      setParts((await call()) ?? []);
      return null;
    });
  };
  const search = () =>
    read(async () => {
      const reply = await hub.call<{ readonly results?: ReadonlyArray<FabPart> }>(
        "mgmt.bom.search",
        {
          project,
          query: query.trim(),
          package: samePackage ? packageName : "",
          library_type: noFee ? "no_fee" : "all",
          min_stock: MIN_STOCK,
          need,
          limit: SEARCH_LIMIT,
        },
        SEARCH_TIMEOUT_MS,
      );
      return reply.results;
    });
  const alternatives = () =>
    read(async () => {
      const reply = await hub.call<{ readonly alternatives?: ReadonlyArray<FabPart> }>(
        "mgmt.bom.alts",
        { project, fab: number, need },
        SEARCH_TIMEOUT_MS,
      );
      return reply.alternatives;
    });
  return (
    <View className="gap-3">
      <AppTextInput
        accessibilityLabel={gt`Search the fab's parts`}
        placeholder={gt`Search the fab's parts`}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={() => {
          if (query.trim() && !busy) search();
        }}
      />
      <View className="-mx-4">
        {packageName ? (
          <ListToggleRow
            label={gt`Only ${{ name: packageName }}`}
            value={samePackage}
            onValueChange={setSamePackage}
          />
        ) : null}
        <ListToggleRow label={gt`Without a loading fee`} value={noFee} onValueChange={setNoFee} />
      </View>
      <View className="flex-row flex-wrap gap-2">
        <Button
          size="compact"
          tone="primary"
          label={gt({ context: "verb, searches the fab's parts" })`Search`}
          disabled={busy || !query.trim()}
          onPress={search}
        />
        {number.startsWith("C") ? (
          <Button
            size="compact"
            label={gt`Alternatives to ${{ number }}`}
            disabled={busy}
            onPress={alternatives}
          />
        ) : null}
      </View>
      {busy ? <PanelWaiting text={gt`Searching…`} /> : <PressNote text={text} failed={failed} />}
      {parts?.length === 0 ? (
        <Text textRole="footnote" className="text-foreground-muted">
          {gt`No part in stock matches.`}
        </Text>
      ) : null}
      {(parts ?? []).map((part, index) => (
        <View
          key={`${part.fab ?? ""}:${part.model ?? index}`}
          className="flex-row items-center gap-3 border-t border-border-subtle pt-3"
        >
          <View className="min-w-0 flex-1 gap-0.5">
            <Text textRole="body" numberOfLines={1}>
              {part.model || part.fab}
            </Text>
            <Text textRole="footnote" className="text-foreground-muted">
              {[part.mfr, part.package, part.fab, part.class].filter(Boolean).join(" · ")}
            </Text>
            <Text textRole="footnote" className="tabular-nums text-foreground-muted">
              {[
                gt`${{ count: shortCount(Math.max(0, part.stock ?? 0)) }} in stock`,
                typeof part.price === "number" ? dollars(part.price) : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
          <Button
            size="compact"
            label={gt({ context: "verb, takes this part for the line" })`Use`}
            disabled={props.busy}
            onPress={() => props.onTake(part)}
          />
        </View>
      ))}
    </View>
  );
}
