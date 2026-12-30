// A Talari skin Hermes wrote in a reply, as a card in its place (DESIGN.md, Workspace): its window in miniature and
// what keeping it does, or why it cannot be kept. Cards are in List cells: their state lives here, by card.
import { computed, signal, Text, untracked, View } from "nsh";
import { readReplySkin } from "../gateway/skin-blocks";
import type { TalariSkin } from "../gateway/skin-format";
import { skinTokens, talariSkinNow } from "../store/appearance";
import { chatProfile } from "../store/chat";
import { writeIntoDraft } from "../store/composer";
import { currentPreferences } from "../store/settings";
import { addReplySkin, keptSkinSource, shaderRefusal } from "../store/skins";
import { animateLayout, Button, Icon, Markdown, ShimmerText, ThemePreview, themeSwatch } from "../ui";
import { SkinGround } from "./Backdrop";

/** Values by card (`reply id:part index`), read where they are used. */
function byCard<T>() {
  const all = signal<Record<string, T>>({});
  return { of: (card: string): T | undefined => all()[card], set: (card: string, value: T) => all.update((was) => ({ ...was, [card]: value })) };
}

// Its JSON shown, the GPU's refusal of its shader, why a keep failed, a keep under way (Apply's or Save's, its pictures
// fetched meanwhile).
const jsonShown = byCard<boolean>();
const refusals = byCard<string>();
const failures = byCard<string | null>();
const keeping = byCard<"apply" | "save" | null>();

/** One skin's block of a reply: Writing a Skin while it is `open`, then the skin, or why it cannot be one. */
export function SkinCard(props: { card: string; code: string; open: boolean }) {
  // Its shaders are compiled as it is read, so a mistake the views would only log reaches Hermes through Ask for a Fix.
  const reading = computed(() => {
    const read = props.open ? null : readReplySkin(props.code);
    const refused = read && !("error" in read) ? shaderRefusal(read.skin) : null;
    return refused ? { error: refused } : read;
  });
  const reason = () => {
    const read = reading();
    if (!read) return null;
    return "error" in read ? read.error : (refusals.of(props.card) ?? null);
  };
  const skin = () => {
    const read = reading();
    return read && !("error" in read) && !refusals.of(props.card) ? read : null;
  };
  return (
    <If when={!props.open} else={<Writing />}>
      <If when={reason()} else={<If when={skin()}>{(read) => <SkinFound card={props.card} code={props.code} reading={read()} />}</If>}>
        {(why) => <Refused why={why()} />}
      </If>
    </If>
  );
}

const cardFrame = "rounded-xl border border-border bg-card";

function Writing() {
  return (
    <View class={`flex-row items-center gap-2 px-3 py-2.5 ${cardFrame}`}>
      <Icon name="palette" size="sm" tone="muted" />
      <ShimmerText text="Writing a Skin" live settled="muted" class="text-sm" />
    </View>
  );
}

function Refused(props: { why: string }) {
  const fix = () => writeIntoDraft(`The talari-skin block in your reply was refused: ${props.why} Please fix it and send the whole block again.`);
  return (
    <View class={`gap-2 p-3 ${cardFrame}`} testID="skin-card-refused">
      <View class="flex-row items-center gap-2">
        <Icon name="circle-alert" size="sm" tone="destructive" />
        <Text class="text-sm font-medium text-foreground">This skin cannot be used</Text>
      </View>
      <Text class="text-sm text-muted-foreground">{props.why}</Text>
      <Button label="Ask for a Fix" icon="wrench" size="sm" onPress={fix} class="self-start" />
    </View>
  );
}

function SkinFound(props: { card: string; code: string; reading: { skin: TalariSkin; json: string } }) {
  const now = () => talariSkinNow(props.reading.skin);
  const kept = () => keptSkinSource(props.reading.skin.id) === props.reading.json;
  const applied = () => kept() && currentPreferences().theme === `skin:${props.reading.skin.id}`;
  const detail = () => {
    const skin = props.reading.skin;
    return [skin.description, skin.author ? `By ${skin.author}` : null].filter(Boolean).join(" · ") || "A Talari skin";
  };
  const moved = () => {
    const count = now().theme?.adjusted.length ?? 0;
    return count ? `${count} ${count === 1 ? "color" : "colors"} moved to stay legible` : null;
  };
  const keep = async (pick: boolean) => {
    keeping.set(props.card, pick ? "apply" : "save");
    failures.set(props.card, await addReplySkin(props.code, pick, untracked(chatProfile)));
    keeping.set(props.card, null);
  };
  const toggleJson = () => {
    animateLayout();
    jsonShown.set(props.card, !jsonShown.of(props.card));
  };
  const ground = () => now().background;
  return (
    <View class="gap-2" testID="skin-card">
      <View class={`flex-row gap-4 p-3 ${cardFrame}`}>
        <View class="h-24 w-42 flex-row overflow-hidden rounded-lg border-2 border-foreground/10">
          <ThemePreview
            swatch={themeSwatch(skinTokens(props.reading.skin))}
            ground={
              <If when={ground()}>
                {(background) => <SkinGround background={background()} paper={skinTokens(props.reading.skin).background} onRefused={(why) => refusals.set(props.card, `The GPU refused its shader: ${why}`)} />}
              </If>
            }
            veil={ground()?.veil ?? undefined}
          />
        </View>
        <View class="flex-1 justify-between gap-2">
          <View class="gap-0.5">
            <Text class="text-sm font-medium text-foreground">{props.reading.skin.name}</Text>
            <Text class="line-clamp-2 text-xs text-muted-foreground">{detail()}</Text>
            <If when={moved()}>{(line) => <Text class="text-xs text-muted-foreground">{line()}</Text>}</If>
          </View>
          <View class="gap-1">
            <View class="flex-row flex-wrap gap-2">
              <Button
                label={applied() ? "Applied" : "Apply"}
                variant="primary"
                size="sm"
                disabled={applied() || !!keeping.of(props.card)}
                loading={keeping.of(props.card) === "apply"}
                onPress={() => void keep(true)}
              />
              <Button
                label={kept() ? "Saved" : "Save"}
                size="sm"
                disabled={kept() || !!keeping.of(props.card)}
                loading={keeping.of(props.card) === "save"}
                onPress={() => void keep(false)}
              />
              <Button label={jsonShown.of(props.card) ? "Hide JSON" : "View JSON"} variant="ghost" size="sm" icon="code" onPress={toggleJson} />
            </View>
            <If when={failures.of(props.card)}>{(failure) => <Text class="text-xs text-destructive">{failure()}</Text>}</If>
          </View>
        </View>
      </View>
      <If when={jsonShown.of(props.card)}>
        <Markdown markdown={`\`\`\`json\n${props.code.trim()}\n\`\`\``} />
      </If>
    </View>
  );
}
