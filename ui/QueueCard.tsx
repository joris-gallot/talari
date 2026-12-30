// The messages queued on a conversation, above the composer: a line each, its actions at its end under the pointer.
import { Scroll, Text, View } from "nsh";
import { Button, IconButton } from "./Button";
import { Icon } from "./Icon";
import { glassSurface } from "./surface";

export interface QueueLine {
  id: string;
  text: string;
  /** Handed to the running turn: it waits there, without actions. */
  steering: boolean;
  onSteer?: () => void;
  onSendNow?: () => void;
  onEdit?: () => void;
  onRemove: () => void;
}

/** "Queued" and how many, then the lines oldest first; `onResume` when a Stop holds them. */
export function QueueCard(props: { lines: readonly QueueLine[]; onResume?: () => void; testID?: string }) {
  return (
    <View testID={props.testID} class={`rounded-lg border border-input p-1 ${glassSurface}`}>
      <View class="h-8 flex-row items-center gap-2 px-2">
        <Icon name="clock" size="sm" tone="muted" />
        <Text role="header" class="text-sm font-medium text-foreground">
          Queued
        </Text>
        <Text class="text-xs tabular-nums text-muted-foreground">{props.lines.length}</Text>
        <View class="flex-1" />
        <If when={props.onResume}>
          {(resume) => (
            <View class="flex-row items-center gap-2">
              <Text class="text-xs text-muted-foreground">Held after a Stop</Text>
              <Button label="Resume" size="sm" variant="outline" onPress={resume()} />
            </View>
          )}
        </If>
      </View>
      <Scroll class="max-h-36 shrink-0">
        <Each of={[...props.lines]} key={(line) => line.id}>
          {(line) => <Line line={line()} />}
        </Each>
      </Scroll>
    </View>
  );
}

function Line(props: { line: QueueLine }) {
  return (
    <View class="group h-8 flex-row items-center gap-2 rounded-sm pl-2 pr-1 hover:bg-foreground/5">
      <Text class={`min-w-0 flex-1 text-sm ${props.line.steering ? "text-muted-foreground" : "text-foreground"}`} style={{ numberOfLines: 1 }}>
        {props.line.text}
      </Text>
      <If
        when={!props.line.steering}
        else={<Text class="text-xs text-muted-foreground">Sending in this turn</Text>}
      >
        <View class="flex-row opacity-0 transition-opacity duration-180 ease-out group-hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none">
          <If when={props.line.onSteer}>{(steer) => <IconButton icon="corner-left-up" label="Send in This Turn" size="sm" tooltipPlacement="top" onPress={steer()} />}</If>
          <If when={props.line.onSendNow}>{(now) => <IconButton icon="play" label="Stop and Send Now" size="sm" tooltipPlacement="top" onPress={now()} />}</If>
          <If when={props.line.onEdit}>{(edit) => <IconButton icon="pencil" label="Edit" size="sm" tooltipPlacement="top" onPress={edit()} />}</If>
          <IconButton icon="x" label="Remove" size="sm" tooltipPlacement="top" onPress={props.line.onRemove} />
        </View>
      </If>
    </View>
  );
}
