// The main window's ground under the veil of the theme's background (DESIGN.md, Foundations, Material): the picture
// the user picked, else the Talari skin's background, a color, a picture, a video or a shader, else with Frosted Glass
// the desktop the system blurs behind the window.
import { createAnimatedValue, Easing, effect, Image, lifecycle, reduceMotion, Shader, ShaderEffect, type ShaderUniform, signal, token, untracked, Video, View } from "nsh";
import { hex, parseColor } from "../gateway/color";
import { declaredUniforms, type SkinBackground } from "../gateway/skin-format";
import { shownTalariSkin } from "../store/appearance";
import { backdropFailed, backdropSource, refuseSkinGround, skinGround, veilPercent, windowGlass } from "../store/backdrop";
import { chatProfile } from "../store/chat";
import { defaultProfile, profileTone } from "../store/profiles";
import { shaderClock } from "../store/skins";
import { shaderStir } from "../store/stir";
import { treatment } from "../skins/wgsl";
import { SkinSprites } from "./SkinSprites";

/** What covers the window behind everything: the user's picture or the skin's background, under the veil; nothing without either. */
export function Backdrop() {
  return (
    <View class="absolute inset-0" style={{ pointerEvents: "none" }} accessibilityElementsHidden>
      <If
        when={backdropSource()}
        else={
          <Each of={skinGround() ? [skinGround()!] : []} key={groundKey}>
            {(ground) => <SkinGround background={ground()} filling onRefused={() => refuseSkin()} />}
          </Each>
        }
      >
        {(src) => <Image src={src()} class="absolute inset-0" style={{ objectFit: "cover" }} fadeDuration={240} onError={backdropFailed} />}
      </If>
      <If when={backdropSource() || skinGround() || windowGlass()}>
        <View class="absolute inset-0 bg-background" style={{ opacity: veilPercent() / 100 }} />
      </If>
    </View>
  );
}

// A ground that draws something else is built anew: one kept would hold its pictures (an effect turned on over a
// moving one shows nothing of the picture under it).
const groundKey = (ground: SkinBackground) => [ground.kind, ground.src, ground.source, ground.effect, !!(ground.halftone || ground.fade)].join("\n");

function refuseSkin() {
  const shown = untracked(shownTalariSkin);
  if (shown) refuseSkinGround(shown.skin.id);
}

/** The open conversation's agent's color, which a skin's shader reads as `accent` (tracked where it is read). */
function accent(): string {
  const tone = profileTone(chatProfile() ?? defaultProfile() ?? "default");
  return shaderColor(token(`profile-${tone}` as Parameters<typeof token>[0]) as string, "#7f7f7f");
}

// A skin's shader stands still while Talari is not the active app, and with Reduce Motion.
const still = () => lifecycle() !== "active" || reduceMotion();

// What a preview's shader reads in place of the window's pointer, typing, replies and work: the pointer in the middle, at rest.
const restingStir: Record<string, ShaderUniform> = { pointer: [0.5, 0.5], typing: 0, speaking: 0, done: 0, busy_time: 0 };

/** A color as a shader takes it. */
function shaderColor(color: string, fallback: string): string {
  const parsed = parseColor(color);
  return parsed ? hex(parsed) : fallback;
}

/**
 * A skin's background filling its box, over its color, its picture or video where `talariSkinNow` located it, its
 * sprites standing on it, all of it drawn as dots or fading into `paper` (the theme's background, or the skin's in a
 * preview) when it asks; `still` holds it as it is now (a tile's preview). `filling`: it is the window's ground, which follows the pointer, typing and
 * replies (a preview reads them at rest). `onRefused` hears the GPU refuse its shader, and why.
 */
export function SkinGround(props: { background: SkinBackground; still?: boolean; filling?: boolean; paper?: string; onRefused?: (reason: string) => void }) {
  // The agent's activity eases between its values, so a shader does not jump.
  const activity = createAnimatedValue(untracked(() => shaderClock().activity));
  effect(() => {
    const to = shaderClock().activity;
    if (props.still || reduceMotion()) activity.set(to);
    else void activity.timing(to, { duration: 360, easing: Easing.inOut(Easing.ease) });
  });
  const uniforms = (source: string): Record<string, ShaderUniform> => {
    const declared = declaredUniforms(source);
    const clock = shaderClock();
    const all: Record<string, ShaderUniform> = {
      day: clock.day,
      season: clock.season,
      activity,
      dark: clock.dark,
      accent: accent(),
      ...(props.filling ? shaderStir() : restingStir),
    };
    return Object.fromEntries(Object.entries(all).filter(([name]) => declared.has(name)));
  };
  const paused = () => props.still || still();
  const treated = () => !!(props.background.halftone || props.background.fade);
  const treatmentUniforms = (): Record<string, ShaderUniform> => ({
    paper: shaderColor(props.paper ?? (token("background") as string), "#808080"),
    cell: props.background.halftone?.cell ?? 0,
    fade_from: props.background.fade?.from ?? 0,
    fade_to: props.background.fade?.to ?? 0,
    ready: loaded() === props.background.src ? 1 : 0,
  });
  // What it draws through moves with what is under it; over a still picture it draws only when that loads or changes.
  const moving = () => !paused() && (kind() !== "image" || !!props.background.effect || props.background.sprites.length > 0);
  const fill = () => ({ backgroundColor: props.background.color ?? undefined });
  const kind = () => props.background.kind;
  // A new source makes a new shader: one kept would take it before its uniforms, and warn of the old ones it lacks.
  const shader = () => (kind() === "shader" && props.background.source ? [props.background.source] : []);
  const effects = () => (props.background.effect ? [props.background.effect] : []);
  const size = signal({ width: 0, height: 0 });
  // Its effect and sprites wait for its picture: before, an effect draws over nothing.
  const loaded = signal<string | null>(null);
  const waiting = () => kind() === "image" && !!props.background.src && loaded() !== props.background.src;
  // Drawn through dots, they show at once: a fade under a still treatment would be caught halfway.
  const appearing = () => `absolute inset-0 ${treated() ? "" : "transition-opacity duration-240 motion-reduce:transition-none"} ${waiting() ? "opacity-0" : "opacity-100"}`;
  return (
    <View class="absolute inset-0" onLayout={(e) => size.set(e.bounds.size)}>
      <ShaderEffect source={treated() ? treatment : undefined} uniforms={treated() ? treatmentUniforms() : {}} paused={!moving()} class="absolute inset-0">
        <View class="absolute inset-0" style={fill()} />
        <Each of={shader()}>
          {(source) => (
            <Shader
              source={source()}
              uniforms={uniforms(source())}
              paused={paused()}
              renderScale={0.5}
              frameRate={props.background.frameRate}
              onError={(e) => props.onRefused?.(e.message)}
              class="absolute inset-0"
            />
          )}
        </Each>
        <If when={kind() === "image" ? props.background.src : null}>
          {(src) => (
            <If
              when={props.background.effect}
              else={<Image src={src()} class="absolute inset-0" style={{ objectFit: "cover" }} fadeDuration={treated() ? 0 : 240} onLoad={() => loaded.set(src())} />}
            >
              <Each of={effects()}>
                {(effect) => (
                  <ShaderEffect source={effect()} uniforms={uniforms(effect())} paused={paused()} class={appearing()}>
                    <Image src={src()} class="absolute inset-0" style={{ objectFit: "cover" }} onLoad={() => loaded.set(src())} />
                  </ShaderEffect>
                )}
              </Each>
            </If>
          )}
        </If>
        <If when={kind() === "video" ? props.background.src : null}>
          {(src) => <Video src={src()} muted repeat paused={paused()} class="absolute inset-0" style={{ objectFit: "cover" }} />}
        </If>
        <View class={appearing()}>
          <SkinSprites sprites={props.background.sprites} width={size().width} height={size().height} paused={paused()} />
        </View>
      </ShaderEffect>
    </View>
  );
}
