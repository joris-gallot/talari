// What stirs a skin's shader besides the clock (DESIGN.md, Foundations, Material): the pointer over the main window,
// the user typing, the open conversation's reply coming in and its end. Animated values, so a shader follows them on
// the UI thread without a render.
import { type AnimatedValue, createAnimatedValue, Easing, reduceMotion, untracked } from "nsh";
import { currentSessionId } from "./chat";
import { onConversationEvent } from "./following";

interface Stir {
  pointerX: AnimatedValue;
  pointerY: AnimatedValue;
  typing: AnimatedValue;
  speaking: AnimatedValue;
  done: AnimatedValue;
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
  });

/** The values a skin's shader reads as `pointer`, `typing`, `speaking` and `done`. */
export function shaderStir() {
  const { pointerX, pointerY, typing, speaking, done } = stir();
  return { pointer: [pointerX, pointerY], typing, speaking, done };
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

let watching = false;

/** Follows the open conversation's replies for the skins. Call it once, from a component. */
export function watchStir() {
  if (watching) return;
  watching = true;
  onConversationEvent(({ sessionId, event }) => {
    if (sessionId !== untracked(currentSessionId)) return;
    if (event.type === "message.delta") spoke();
    else if (event.type === "message.complete" && event.status === "complete") ended();
  });
}
