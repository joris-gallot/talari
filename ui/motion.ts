// Motion tokens. DESIGN.md lists which state change uses which.
import { LayoutAnimation, type LayoutAnimationConfig, reduceMotion } from "nsh";

/** Durations in milliseconds, for motions and animated values. */
export const duration = {
  /** A hover wash, a color change. */
  instant: 120,
  /** A press, a control's state. */
  fast: 180,
  /** Moving into place: a selection, an icon swap, a popup leaving. */
  base: 240,
  /** Reveals: a popup or a dialog opening, a message arriving. */
  slow: 360,
} as const;

/** `LayoutAnimation.configureNext` moving frames into place, `base`: a config needs its `update` phase, or nothing moves. */
export const layoutMove: LayoutAnimationConfig = { duration: duration.base, update: { type: "easeInEaseOut" } };

/** The same, with what comes in fading in and what leaves fading out (a panel appearing above the composer). */
export const layoutFade: LayoutAnimationConfig = {
  duration: duration.base,
  update: { type: "easeInEaseOut" },
  create: { type: "easeOut", property: "opacity" },
  delete: { type: "easeIn", property: "opacity" },
};

/** A tree's branch opening: the rows under it make room first, then its rows fade into the space, so none is drawn over another. */
export const layoutUnfold: LayoutAnimationConfig = {
  duration: duration.base,
  update: { type: "easeInEaseOut" },
  create: { type: "easeInEaseOut", property: "opacity", delay: 120, duration: duration.slow },
};

/** A tree's branch closing: its rows fade out first, then the rows under it move up. */
export const layoutFold: LayoutAnimationConfig = {
  duration: duration.base,
  update: { type: "easeInEaseOut", delay: 80 },
  delete: { type: "easeOut", property: "opacity", duration: duration.instant },
};

/** The soft settle presses and washes share (an ease-out with a long tail). */
const settle = "ease-[cubic-bezier(0.22,1,0.36,1)]";

/** Hover and press layers of a control: a wash fading in, then a press to 0.97. */
export const controlMotion = `transition duration-180 ${settle} active:scale-97 motion-reduce:transition-none motion-reduce:active:scale-100`;

/** The same for icon buttons, which press a little deeper. */
export const iconControlMotion = `transition duration-180 ${settle} active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100`;

/** A row's hover wash, with no press scale (rows sit edge to edge). */
export const rowMotion = `transition-colors duration-120 ease-out motion-reduce:transition-none`;

/** Animates the next layout change with `config`, unless the user asked for reduced motion (then it happens at once). */
export function animateLayout(config: LayoutAnimationConfig = layoutMove) {
  if (!reduceMotion()) LayoutAnimation.configureNext(config);
}
