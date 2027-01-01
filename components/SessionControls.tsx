// The open conversation's goal, loop and heartbeat, above the composer: where each stands, and Pause, Resume, Clear
// or Stop on it.
import { cleanup, signal } from "nsh";
import {
  type ControlAction,
  controlActionLabels,
  type GoalState,
  goalActions,
  goalLine,
  heartbeatLine,
  hasControls,
  loopLine,
  turnsLine,
} from "../gateway/controls";
import { controlFailure, controlPending, openControls, runControl } from "../store/controls";
import { type ControlButton, ControlCard, ControlRow, ControlSubrow, type IconName, type IconTone } from "../ui";

const actionIcons: Record<ControlAction, IconName> = {
  "goal.pause": "pause",
  "goal.resume": "play",
  "goal.clear": "x",
  "goal.unwait": "fast-forward",
  "loop.pause": "pause",
  "loop.resume": "play",
  "loop.stop": "x",
  "heartbeat.pause": "pause",
  "heartbeat.resume": "play",
  "heartbeat.clear": "x",
};

const goalTones: Record<GoalState, IconTone> = {
  "active": "success",
  "waiting": "warning",
  "needs-you": "warning",
  "blocked": "destructive",
  "paused": "warning",
  "out-of-turns": "warning",
  "done": "muted",
};

const button = (action: ControlAction): ControlButton => ({
  label: controlActionLabels[action],
  icon: actionIcons[action],
  onPress: () => void runControl(action),
  loading: controlPending() === action,
  disabled: controlPending() !== null && controlPending() !== action,
});

export function SessionControls() {
  // Lines saying "Next at" or "Due now" follow the clock.
  const now = signal(Date.now());
  const timer = setInterval(() => now.set(Date.now()), 30_000);
  cleanup(() => clearInterval(timer));

  return (
    <If when={hasControls(openControls())}>
      <ControlCard testID="session-controls" failure={controlFailure()}>
        <If when={openControls().goal}>
          {(goal) => (
            <ControlRow
              testID="goal"
              icon="target"
              tone={goalTones[goal().state]}
              title={goal().title}
              line={goalLine(goal(), now())}
              meta={goal().state === "done" ? null : turnsLine(goal())}
              actions={goalActions(goal()).map(button)}
            >
              <Each of={goal().subgoals}>{(subgoal) => <ControlSubrow text={subgoal()} />}</Each>
            </ControlRow>
          )}
        </If>
        <If when={openControls().loop}>
          {(loop) => (
            <ControlRow
              testID="loop"
              icon="repeat"
              tone={loop().paused ? "warning" : "muted"}
              title={loop().prompt}
              line={loopLine(loop(), now())}
              actions={[button(loop().paused ? "loop.resume" : "loop.pause"), button("loop.stop")]}
            />
          )}
        </If>
        <If when={openControls().heartbeat}>
          {(heartbeat) => (
            <ControlRow
              testID="heartbeat"
              icon="heart-pulse"
              tone={heartbeat().paused ? "warning" : "muted"}
              title={heartbeat().prompt}
              line={heartbeatLine(heartbeat())}
              actions={[button(heartbeat().paused ? "heartbeat.resume" : "heartbeat.pause"), button("heartbeat.clear")]}
            />
          )}
        </If>
      </ControlCard>
    </If>
  );
}
