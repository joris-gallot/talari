import { createMotion, Image, reduceMotion, signal, Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { TooltipLabel } from "./Button";
import { Icon } from "./Icon";
import { Spinner } from "./Spinner";
import { duration } from "./motion";
import { focusRing } from "./classes";

export type AttachmentTileSize = "sm" | "md";

// Composer tiles are 56pt; a message's images show larger.
const imageFrame: Record<AttachmentTileSize, string> = { sm: "size-14", md: "size-30" };
const chipFrame: Record<AttachmentTileSize, string> = { sm: "h-14", md: "h-12" };

/** An attachment going to the gateway ahead of its message: waiting its turn, or on its way. */
export type AttachmentUpload = "waiting" | "sending";

/**
 * One attachment: an image as a rounded thumbnail (a muted tile with an image icon until `src` loads, and if it does
 * not), any other file as a chip with its name and `detail`. `onRemove` adds a remove button in its corner; `appear`
 * grows it in, for one just added. One with an `upload` is dimmed, a spinner at an image's center, or in a file's icon's
 * place, while it is on its way.
 */
export function AttachmentTile(props: {
  kind: "image" | "file";
  name: string;
  detail?: string | null;
  src?: string | null;
  size?: AttachmentTileSize;
  onRemove?: () => void;
  appear?: boolean;
  upload?: AttachmentUpload | null;
}) {
  const size = () => props.size ?? "sm";
  const grow = createMotion();
  const loaded = signal(false);
  if (props.appear && !reduceMotion()) {
    void grow.play({
      duration: duration.base,
      keyframes: [
        { opacity: 0, scale: 0.9, easing: "easeOut" },
        { opacity: 1, scale: 1 },
      ],
    });
  }
  return (
    <View style={grow.style} class="shrink-0 p-1">
      <If
        when={props.kind === "image"}
        else={
          <View class={`flex-row items-center gap-2 rounded-md bg-foreground/5 pl-2.5 pr-3 transition-opacity duration-180 ease-out motion-reduce:transition-none ${props.upload ? "opacity-60" : "opacity-100"} ${chipFrame[size()]}`}>
            <If when={props.upload === "sending"} else={<Icon name="file" size="md" tone="muted" />}>
              <Spinner size="md" tone="muted" />
            </If>
            <View class="max-w-44 gap-0.5">
              <Text style={{ numberOfLines: 1, textOverflow: "ellipsis-middle" }} class="text-sm text-foreground">
                {props.name}
              </Text>
              <If when={props.detail}>
                <Text class="text-xs text-muted-foreground">{props.detail}</Text>
              </If>
            </View>
          </View>
        }
      >
        <View accessible accessibilityLabel={props.name} tooltip={<TooltipLabel text={props.name} placement="top" />} class={`items-center justify-center overflow-hidden rounded-md bg-foreground/5 ${imageFrame[size()]}`}>
          <View class={`absolute inset-0 items-center justify-center transition-opacity duration-180 ease-out motion-reduce:transition-none ${props.upload ? "opacity-60" : "opacity-100"}`}>
            <Icon name="image" size="md" tone="muted" class={loaded() ? "opacity-0" : "opacity-100"} />
            <If when={props.src}>
              <Image
                src={props.src ?? undefined}
                fadeDuration={reduceMotion() ? 0 : duration.base}
                onLoad={() => loaded.set(true)}
                style={{ objectFit: "cover" }}
                class="absolute inset-0"
              />
            </If>
          </View>
          <If when={props.upload === "sending"}>
            <View class="rounded-full bg-background/80 p-1">
              <Spinner size="xs" />
            </View>
          </If>
        </View>
      </If>
      <If when={props.onRemove}>
        <BaseButton
          onPress={() => props.onRemove?.()}
          accessibilityLabel={`Remove ${props.name}`}
          class={`absolute right-0 top-0 size-5 items-center justify-center rounded-full border border-input bg-background transition-colors duration-120 hover:bg-secondary ${focusRing}`}
        >
          <Icon name="x" size="xs" tone="muted" />
        </BaseButton>
      </If>
    </View>
  );
}
