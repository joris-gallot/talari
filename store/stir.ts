// What stirs a skin's shader besides the clock (DESIGN.md, Foundations, Material): the pointer over the main window,
// the user typing, the open conversation's reply coming in and its end, and the time its agent has spent working.
// Animated values, so a shader follows them on the UI thread without a render.
import { type AnimatedValue, createAnimatedValue, Easing, effect, reduceMotion, untracked } from "nsh";
import { groundReads } from "./backdrop";
import { currentSessionId } from "./chat";
import { onConversationEvent } from "./following";
import { agentWorking } from "./skins";
import { inFront } from "./workspace";

interface Stir {
  pointerX: AnimatedValue;
  pointerY: AnimatedValue;
  typing: AnimatedValue;
  speaking: AnimatedValue;
  done: AnimatedValue;
  busy: AnimatedValue;
}

let made: Stir | null = null;
// Made once something reads them: the app is mounted by then.
const stir = (): Stir =>
  (made ??= {
    pointerX: createAnimatedValue(0.5),
    pointerY: createAnimatedValue(0.5),
    typing: createAnimatedValue(0),
    speaking: createAnimatedValue(0),
    done: createAnimatedValue(0),
    busy: createAnimatedValue(0),
  });

/** The values a skin's shader reads as `pointer`, `typing`, `speaking`, `done` and `busy_time`. */
export function shaderStir() {
  const { pointerX, pointerY, typing, speaking, done, busy } = stir();
  return { pointer: [pointerX, pointerY], typing, speaking, done, busy_time: busy };
}

const easeOut = Easing.out(Easing.ease);
const still = () => untracked(reduceMotion);

/** The pointer is at `x`, `y` in a window `width` by `height` (points): a shader reads where, 0 to 1 from the top left. */
export function movePointer(x: number, y: number, width: number, height: number) {
  if (still() || width <= 0 || height <= 0) return;
  const { pointerX, pointerY } = stir();
  void pointerX.timing(Math.min(1, Math.max(0, x / width)), { duration: 180, easing: easeOut });
  void pointerY.timing(Math.min(1, Math.max(0, y / height)), { duration: 180, easing: easeOut });
}

/** Up while it is fed, back to 0 once it stops: `rise` ms up, `rest` ms after the last feed, `fall` ms down. */
function envelope(value: () => AnimatedValue, rise: number, rest: number, fall: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return () => {
    if (still()) return;
    void value().timing(1, { duration: rise, easing: easeOut });
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void value().timing(0, { duration: fall, easing: Easing.inOut(Easing.ease) });
    }, rest);
  };
}

/** The user typed in the composer. */
export const typed = envelope(() => stir().typing, 160, 700, 1200);

const spoke = envelope(() => stir().speaking, 120, 500, 900);

function ended() {
  if (still()) return;
  const { done } = stir();
  done.set(1);
  void done.timing(0, { duration: 1800, easing: easeOut });
}

// `busy_time` runs as a long linear timing, an hour at a time, and stops where it is: a shader adds it to `nsh.time`
// to speed up while the agent works without a jump. Steps queue, so a restart starts from where the stop left it.
const hour = 3600;
let busyAt = 0;
let busyOn = false;
let busySteps = Promise.resolve();

function busyFor(on: boolean) {
  if (on === busyOn) return;
  busyOn = on;
  busySteps = busySteps.then(async () => {
    const { busy } = stir();
    if (on) advance(busy);
    else busyAt = (await busy.stop()).value;
  });
}

function advance(busy: AnimatedValue) {
  void busy.timing(busyAt + hour, { duration: hour * 1000, easing: Easing.linear }).then(({ finished }) => {
    if (!finished || !busyOn) return;
    busyAt += hour;
    advance(busy);
  });
}

let watching = false;

/** Follows the open conversation's agent and replies for the skins. Call it once, from a component. */
export function watchStir() {
  if (watching) return;
  watching = true;
  // Only while the window's ground reads it: a running timing keeps frames coming.
  effect(() => busyFor(agentWorking() && inFront() && !reduceMotion() && groundReads("busy_time")));
  onConversationEvent(({ sessionId, event }) => {
    if (sessionId !== untracked(currentSessionId)) return;
    if (event.type === "message.delta") spoke();
    else if (event.type === "message.complete" && event.status === "complete") ended();
  });
}
