// One icon family (Lucide, ISC: ui/icons/LICENSE), drawn as template SVGs tinted from the theme.
import { Image, View } from "nsh";
import appWindow from "./icons/app-window.svg";
import archive from "./icons/archive.svg";
import archiveRestore from "./icons/archive-restore.svg";
import arrowDown from "./icons/arrow-down.svg";
import arrowUp from "./icons/arrow-up.svg";
import arrowUpRight from "./icons/arrow-up-right.svg";
import atSign from "./icons/at-sign.svg";
import bell from "./icons/bell.svg";
import bookOpen from "./icons/book-open.svg";
import brain from "./icons/brain.svg";
import check from "./icons/check.svg";
import chevronRight from "./icons/chevron-right.svg";
import chevronsUpDown from "./icons/chevrons-up-down.svg";
import circle from "./icons/circle.svg";
import circleAlert from "./icons/circle-alert.svg";
import circleArrowDown from "./icons/circle-arrow-down.svg";
import circleCheck from "./icons/circle-check.svg";
import circleDot from "./icons/circle-dot.svg";
import circleX from "./icons/circle-x.svg";
import clock from "./icons/clock.svg";
import code from "./icons/code.svg";
import copy from "./icons/copy.svg";
import cornerDownLeft from "./icons/corner-down-left.svg";
import cornerLeftUp from "./icons/corner-left-up.svg";
import download from "./icons/download.svg";
import ellipsis from "./icons/ellipsis.svg";
import eye from "./icons/eye.svg";
import fastForward from "./icons/fast-forward.svg";
import file from "./icons/file.svg";
import fileDiff from "./icons/file-diff.svg";
import fileDown from "./icons/file-down.svg";
import flame from "./icons/flame.svg";
import folder from "./icons/folder.svg";
import folderCheck from "./icons/folder-check.svg";
import gitBranch from "./icons/git-branch.svg";
import gitCompare from "./icons/git-compare.svg";
import globe from "./icons/globe.svg";
import hand from "./icons/hand.svg";
import heartPulse from "./icons/heart-pulse.svg";
import history from "./icons/history.svg";
import image from "./icons/image.svg";
import info from "./icons/info.svg";
import keyRound from "./icons/key-round.svg";
import keyboard from "./icons/keyboard.svg";
import layers from "./icons/layers.svg";
import listChecks from "./icons/list-checks.svg";
import loaderCircle from "./icons/loader-circle.svg";
import mail from "./icons/mail.svg";
import mailOpen from "./icons/mail-open.svg";
import messageCircleQuestionMark from "./icons/message-circle-question-mark.svg";
import mic from "./icons/mic.svg";
import mousePointer from "./icons/mouse-pointer.svg";
import palette from "./icons/palette.svg";
import panelLeft from "./icons/panel-left.svg";
import panelRight from "./icons/panel-right.svg";
import paperclip from "./icons/paperclip.svg";
import pause from "./icons/pause.svg";
import pencil from "./icons/pencil.svg";
import pin from "./icons/pin.svg";
import pinOff from "./icons/pin-off.svg";
import play from "./icons/play.svg";
import plug from "./icons/plug.svg";
import plus from "./icons/plus.svg";
import refreshCw from "./icons/refresh-cw.svg";
import repeat from "./icons/repeat.svg";
import rotateCcw from "./icons/rotate-ccw.svg";
import search from "./icons/search.svg";
import server from "./icons/server.svg";
import settings from "./icons/settings.svg";
import shieldCheck from "./icons/shield-check.svg";
import smartphone from "./icons/smartphone.svg";
import smilePlus from "./icons/smile-plus.svg";
import sparkles from "./icons/sparkles.svg";
import square from "./icons/square.svg";
import squareTerminal from "./icons/square-terminal.svg";
import target from "./icons/target.svg";
import textQuote from "./icons/text-quote.svg";
import trash2 from "./icons/trash-2.svg";
import users from "./icons/users.svg";
import volume2 from "./icons/volume-2.svg";
import wrench from "./icons/wrench.svg";
import x from "./icons/x.svg";

const icons = {
  "app-window": appWindow,
  "archive": archive,
  "archive-restore": archiveRestore,
  "arrow-down": arrowDown,
  "arrow-up": arrowUp,
  "arrow-up-right": arrowUpRight,
  "at-sign": atSign,
  "bell": bell,
  "book-open": bookOpen,
  "brain": brain,
  "check": check,
  "chevron-right": chevronRight,
  "chevrons-up-down": chevronsUpDown,
  "circle": circle,
  "circle-alert": circleAlert,
  "circle-arrow-down": circleArrowDown,
  "circle-check": circleCheck,
  "circle-dot": circleDot,
  "circle-x": circleX,
  "clock": clock,
  "code": code,
  "copy": copy,
  "corner-down-left": cornerDownLeft,
  "corner-left-up": cornerLeftUp,
  "download": download,
  "ellipsis": ellipsis,
  "eye": eye,
  "fast-forward": fastForward,
  "file": file,
  "file-diff": fileDiff,
  "file-down": fileDown,
  "flame": flame,
  "folder": folder,
  "folder-check": folderCheck,
  "git-branch": gitBranch,
  "git-compare": gitCompare,
  "globe": globe,
  "hand": hand,
  "heart-pulse": heartPulse,
  "history": history,
  "image": image,
  "info": info,
  "key-round": keyRound,
  "keyboard": keyboard,
  "layers": layers,
  "list-checks": listChecks,
  "loader-circle": loaderCircle,
  "mail": mail,
  "mail-open": mailOpen,
  "message-circle-question-mark": messageCircleQuestionMark,
  "mic": mic,
  "mouse-pointer": mousePointer,
  "palette": palette,
  "panel-left": panelLeft,
  "panel-right": panelRight,
  "paperclip": paperclip,
  "pause": pause,
  "pencil": pencil,
  "pin": pin,
  "pin-off": pinOff,
  "play": play,
  "plug": plug,
  "plus": plus,
  "refresh-cw": refreshCw,
  "repeat": repeat,
  "rotate-ccw": rotateCcw,
  "search": search,
  "server": server,
  "settings": settings,
  "shield-check": shieldCheck,
  "smartphone": smartphone,
  "smile-plus": smilePlus,
  "sparkles": sparkles,
  "square": square,
  "square-terminal": squareTerminal,
  "target": target,
  "text-quote": textQuote,
  "trash-2": trash2,
  "users": users,
  "volume-2": volume2,
  "wrench": wrench,
  "x": x,
};

export type IconName = keyof typeof icons;
export type IconSize = "xs" | "sm" | "md";
export type IconTone = "foreground" | "muted" | "primary" | "on-primary" | "on-profile" | "destructive" | "success" | "warning";

/** The box of an icon of each size, which provider logos share. */
export const iconSizeClass: Record<IconSize, string> = { xs: "size-3", sm: "size-3.5", md: "size-4" };

const toneClass: Record<IconTone, string> = {
  "foreground": "tint-foreground",
  "muted": "tint-muted-foreground",
  "primary": "tint-primary",
  "on-primary": "tint-primary-foreground",
  "on-profile": "tint-profile-foreground",
  "destructive": "tint-destructive",
  "success": "tint-success",
  "warning": "tint-warning",
};

/** A decorative icon: the control around it carries the accessible name. */
export function Icon(props: { name: IconName; size?: IconSize; tone?: IconTone; class?: string }) {
  return (
    <Image
      src={icons[props.name]}
      accessibilityElementsHidden
      class={`${iconSizeClass[props.size ?? "md"]} ${toneClass[props.tone ?? "foreground"]} ${props.class ?? ""}`}
    />
  );
}

/** One of a few icons in the same place: the one shown grows in from 0.6 as the one leaving shrinks and fades. */
export function IconSwap(props: { name: IconName; among: readonly IconName[]; size?: IconSize; tone?: IconTone }) {
  return (
    <View class={`items-center justify-center ${iconSizeClass[props.size ?? "md"]}`}>
      <Each of={props.among as IconName[]}>
        {(name) => (
          <View
            class={`absolute inset-0 items-center justify-center transition duration-240 ease-out motion-reduce:transition-none ${
              name() === props.name ? "scale-100 opacity-100" : "scale-[0.6] opacity-0"
            }`}
          >
            <Icon name={name()} size={props.size} tone={props.tone} />
          </View>
        )}
      </Each>
    </View>
  );
}
