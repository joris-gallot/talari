// One icon family (Lucide, ISC: ui/icons/LICENSE), drawn as template SVGs tinted from the theme.
import { Image } from "nsh";
import archive from "./icons/archive.svg";
import archiveRestore from "./icons/archive-restore.svg";
import arrowDown from "./icons/arrow-down.svg";
import arrowUp from "./icons/arrow-up.svg";
import brain from "./icons/brain.svg";
import check from "./icons/check.svg";
import clock from "./icons/clock.svg";
import chevronRight from "./icons/chevron-right.svg";
import chevronsUpDown from "./icons/chevrons-up-down.svg";
import circleAlert from "./icons/circle-alert.svg";
import copy from "./icons/copy.svg";
import ellipsis from "./icons/ellipsis.svg";
import flame from "./icons/flame.svg";
import loaderCircle from "./icons/loader-circle.svg";
import messageCircleQuestionMark from "./icons/message-circle-question-mark.svg";
import panelLeft from "./icons/panel-left.svg";
import pencil from "./icons/pencil.svg";
import plus from "./icons/plus.svg";
import search from "./icons/search.svg";
import server from "./icons/server.svg";
import settings from "./icons/settings.svg";
import sparkles from "./icons/sparkles.svg";
import square from "./icons/square.svg";
import trash2 from "./icons/trash-2.svg";
import unplug from "./icons/unplug.svg";
import wrench from "./icons/wrench.svg";
import x from "./icons/x.svg";

const icons = {
  "archive": archive,
  "archive-restore": archiveRestore,
  "arrow-down": arrowDown,
  "arrow-up": arrowUp,
  "brain": brain,
  "check": check,
  "clock": clock,
  "chevron-right": chevronRight,
  "chevrons-up-down": chevronsUpDown,
  "circle-alert": circleAlert,
  "copy": copy,
  "ellipsis": ellipsis,
  "flame": flame,
  "loader-circle": loaderCircle,
  "message-circle-question-mark": messageCircleQuestionMark,
  "panel-left": panelLeft,
  "pencil": pencil,
  "plus": plus,
  "search": search,
  "server": server,
  "settings": settings,
  "sparkles": sparkles,
  "square": square,
  "trash-2": trash2,
  "unplug": unplug,
  "wrench": wrench,
  "x": x,
};

export type IconName = keyof typeof icons;
export type IconSize = "xs" | "sm" | "md";
export type IconTone = "foreground" | "muted" | "primary" | "on-primary" | "destructive" | "success" | "effort-max" | "effort-ultra";

const sizeClass: Record<IconSize, string> = { xs: "size-3", sm: "size-3.5", md: "size-4" };

const toneClass: Record<IconTone, string> = {
  "foreground": "tint-foreground",
  "muted": "tint-muted-foreground",
  "primary": "tint-primary",
  "on-primary": "tint-primary-foreground",
  "destructive": "tint-destructive",
  "success": "tint-success",
  "effort-max": "tint-effort-max",
  "effort-ultra": "tint-effort-ultra",
};

/** A decorative icon: the control around it carries the accessible name. */
export function Icon(props: { name: IconName; size?: IconSize; tone?: IconTone; class?: string }) {
  return (
    <Image
      src={icons[props.name]}
      accessibilityElementsHidden
      class={`${sizeClass[props.size ?? "md"]} ${toneClass[props.tone ?? "foreground"]} ${props.class ?? ""}`}
    />
  );
}
