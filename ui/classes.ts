// Class strings the controls share. Colors still come from theme.json; these only name a recurring role.

/** The keyboard focus ring: 2pt of `ring` at 60%. */
export const focusRing = "focus-visible:ring-2 focus-visible:ring-ring/60";

/** A pressable row's or button's wash: `foreground/5` under the pointer, `foreground/10` pressed. */
export const wash = "hover:bg-foreground/5 active:bg-foreground/10";

/** A menu item: the wash under the pointer or the keyboard's focus, `instant`. */
export const menuRow = "transition-colors duration-120 hover:bg-foreground/5 focus:bg-foreground/5 motion-reduce:transition-none";

/** A popup's surface (menus, the model and agent menus): `popover`, a border, a shadow, fading `fast`. */
export const popupSurface = "rounded-md border border-border bg-popover p-1 shadow-lg transition duration-180 ease-out motion-reduce:transition-none";
