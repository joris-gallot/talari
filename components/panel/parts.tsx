// What the panel's views share: their header, how a read shows while it loads or once it failed, an empty state, and
// the conversation's folder they read from.
import { effect, type JSX, Text, untracked, View } from "nsh";
import { inFolder } from "../../gateway/files";
import { panelRepository } from "../../store/changes";
import { chatLiveId, turnRunning } from "../../store/chat";
import { panelFolder } from "../../store/files";
import { Icon, type IconName, LoadFailed, LoadingSpinner } from "../../ui";

/**
 * A view's header: its title (with `detail` beside it) or the path it shows, then its commands (`children`) at the
 * end.
 */
export function PanelHeader(props: { title?: string; path?: string; detail?: JSX.Element; children?: JSX.Element }) {
  return (
    <View class="h-9 flex-row items-center gap-1 pl-4 pr-1.5">
      <If when={props.path}>
        {(path) => (
          <Text style={{ numberOfLines: 1, textOverflow: "ellipsis-middle" }} class="shrink text-xs text-muted-foreground">
            {path()}
          </Text>
        )}
      </If>
      <If when={props.title}>
        {(title) => (
          <View class="min-w-0 shrink flex-row items-center gap-2">
            <Text style={{ numberOfLines: 1 }} class="shrink text-sm font-medium text-foreground">
              {title()}
            </Text>
            {props.detail}
          </View>
        )}
      </If>
      <View class="flex-1" />
      {props.children}
    </View>
  );
}

/** A read under way: a small spinner under the header, or, with `fill`, one centered in the view. */
export function PanelLoading(props: { label: string; fill?: boolean }) {
  return (
    <View class={props.fill ? "flex-1 items-center justify-center" : "items-center py-6"}>
      <LoadingSpinner label={props.label} size={props.fill ? undefined : "sm"} />
    </View>
  );
}

/** A read that failed: why, and Retry. */
export function PanelFailed(props: { message: string; onRetry: () => void }) {
  return (
    <View class="px-4 py-3">
      <LoadFailed message={props.message} onRetry={props.onRetry} />
    </View>
  );
}

/** A view's empty state: an icon over a muted line, centered, and what to do about it. */
export function PanelNote(props: { icon: IconName; text: string; children?: JSX.Element }) {
  return (
    <View class="flex-1 items-center justify-center gap-3 px-6">
      <Icon name={props.icon} size="md" tone="muted" />
      <Text class="text-center text-sm text-muted-foreground">{props.text}</Text>
      {props.children}
    </View>
  );
}

/** Reads again with `read` each time the conversation's turn ends: its agent may have changed files. */
export function rereadAfterTurns(read: () => void) {
  let running = untracked(turnRunning);
  effect(() => {
    const now = turnRunning();
    if (running && !now) untracked(read);
    running = now;
  });
}

/** The conversation's folder, once known. */
export const folderCwd = () => {
  const read = panelFolder();
  return read?.state === "ready" ? read.cwd : null;
};

/** The repository holding the conversation's folder, once known (`null` too when it is in none). */
export const repositoryRoot = () => {
  const read = panelRepository();
  return read?.state === "ready" ? read.root : null;
};

/** Whether the file at `path` can have versions: in the folder of a conversation running live, whose checkpoints Hermes reads. */
export const versioned = (path: string) => {
  const base = folderCwd();
  return !!chatLiveId() && !!base && inFolder(path, base) !== path;
};
