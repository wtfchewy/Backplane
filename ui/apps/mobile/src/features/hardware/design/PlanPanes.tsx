/** What was picked in the routing plan, and what the person can change about it. */
import type { PlanEdit } from "@t3tools/backplane/hardware/plan";
import type { PlanItem, PlanPlacement } from "@t3tools/backplane/hardware/planModel";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { ListChoiceRow } from "../../../components/ui/ListChoiceRow";
import { ListSection } from "../../../components/ui/ListSection";
import { ListToggleRow } from "../../../components/ui/ListToggleRow";
import { SidePane } from "../panes";
import { FieldEditor, PressNote, TONE_TEXT } from "./parts";

const LEAST_WIDTH_MM = 0.15;
const MOST_WIDTH_MM = 25;

export function NothingPickedPane() {
  const gt = useGT();
  return (
    <SidePane title={gt`Route`}>
      <Text textRole="footnote" className="px-2 text-foreground-muted">
        {gt`Pick a route or a group of parts to change it.`}
      </Text>
    </SidePane>
  );
}

export function RoutePane(props: {
  readonly item: PlanItem;
  readonly layer: string;
  readonly choices: ReadonlyArray<string>;
  readonly titleOf: (layer: string) => string;
  readonly note: string | null;
  readonly failed: boolean;
  readonly onSet: (fields: PlanEdit) => void;
  readonly onNote: (note: string) => void;
  readonly approve: ((yes: boolean) => void) | null;
}) {
  const gt = useGT();
  const { item, approve } = props;
  const [note, setNote] = useState("");
  const saved = String(item.width ?? "");
  const [width, setWidth] = useState(saved);
  const millimetres = Number(width.replace(",", "."));
  return (
    <SidePane
      title={item.name || item.id}
      subtitle={[item.state_label, item.impedance].filter(Boolean).join(" · ")}
    >
      {item.problem_text ? (
        <Text textRole="footnote" className={TONE_TEXT.bad}>
          {item.problem_text}
        </Text>
      ) : null}
      {item.why ? (
        <Text textRole="footnote" className="text-foreground-muted">
          {item.why}
        </Text>
      ) : null}
      {approve && (item.can_approve || item.can_reject) ? (
        <View className="flex-row gap-2">
          {item.can_approve ? (
            <Button
              tone="primary"
              size="compact"
              label={item.state === "failed" ? gt`Retry` : gt`Approve`}
              onPress={() => approve(true)}
            />
          ) : null}
          {item.can_reject ? (
            <Button size="compact" label={gt`Reject`} onPress={() => approve(false)} />
          ) : null}
        </View>
      ) : null}
      <PressNote text={props.note} failed={props.failed} />
      <ListSection>
        <ListToggleRow
          label={gt`Lock`}
          description={gt`Agents leave it as it is.`}
          value={item.locked === true}
          onValueChange={(locked) => props.onSet({ locked })}
        />
      </ListSection>
      {item.locked || item.kind !== "corridor" ? null : (
        <FieldEditor
          label={gt`Width in mm`}
          keyboardType="decimal-pad"
          value={width}
          saved={saved}
          disabled={false}
          valid={millimetres >= LEAST_WIDTH_MM && millimetres <= MOST_WIDTH_MM}
          onChange={setWidth}
          onSave={() => props.onSet({ width: millimetres })}
        />
      )}
      {item.locked || props.choices.length < 2 ? null : (
        <ListSection title={gt`Layer`}>
          {props.choices.map((layer, index) => (
            <ListChoiceRow
              key={layer}
              label={props.titleOf(layer)}
              selected={layer === props.layer}
              separated={index > 0}
              onPress={() => {
                if (layer !== props.layer) props.onSet({ layer });
              }}
            />
          ))}
        </ListSection>
      )}
      <View className="gap-2">
        {(item.notes ?? []).map((line, index) => (
          <Text key={`${index}:${line}`} textRole="footnote">
            {line}
          </Text>
        ))}
        <AppTextInput
          multiline
          accessibilityLabel={gt`Note for the agent`}
          placeholder={gt`Note for the agent`}
          value={note}
          onChangeText={setNote}
        />
        {note.trim() ? (
          <Button
            size="compact"
            label={gt`Add the note`}
            onPress={() => {
              props.onNote(note.trim());
              setNote("");
            }}
          />
        ) : null}
      </View>
      {item.locked || item.edited ? (
        <Text textRole="footnote" className="text-foreground-muted">
          {gt`Agents keep what you changed or locked.`}
        </Text>
      ) : null}
    </SidePane>
  );
}

export function GroupPane(props: {
  readonly placement: PlanPlacement;
  readonly onSet: (fields: PlanEdit) => void;
  readonly onDelete: () => void;
}) {
  const gt = useGT();
  const { placement } = props;
  const parts = placement.parts ?? [];
  return (
    <SidePane
      title={placement.name || placement.id}
      subtitle={gt`${{ count: parts.length }} parts`}
    >
      <Text textRole="footnote" selectable className="font-mono text-foreground-muted">
        {parts.join(", ")}
      </Text>
      <ListSection>
        <ListToggleRow
          label={gt`Lock`}
          description={gt`Agents leave it as it is.`}
          value={placement.locked === true}
          onValueChange={(locked) => props.onSet({ locked })}
        />
      </ListSection>
      {placement.locked ? null : (
        <Button tone="danger" label={gt`Delete this group`} onPress={props.onDelete} />
      )}
    </SidePane>
  );
}
