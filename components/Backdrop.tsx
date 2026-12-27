// The main window's ground under the veil of the theme's background (DESIGN.md, Foundations, Material): the picture
// the user picked, else the Talari skin's background, a color, a picture, a video or a shader.
import { createAnimatedValue, Easing, effect, Image, lifecycle, reduceMotion, Shader, ShaderEffect, type ShaderUniform, token, untracked, Video, View } from "nsh";
import { hex, parseColor } from "../gateway/color";
import { declaredUniforms, type SkinBackground } from "../gateway/skin-format";
import { shownTalariSkin } from "../store/appearance";
import { backdropFailed, backdropSource, refuseSkinGround, skinGround, veilPercent } from "../store/backdrop";
import { chatProfile } from "../store/chat";
import { defaultProfile, profileTone } from "../store/profiles";
import { shaderClock } from "../store/skins";

/** What covers the window behind everything: the user's picture or the skin's background, under the veil; nothing without either. */
export function Backdrop() {
  return (
    <View class="absolute inset-0" style={{ pointerEvents: "none" }} accessibilityElementsHidden>
      <If
        when={backdropSource()}
        else={<If when={skinGround()}>{(ground) => <SkinGround background={ground()} onRefused={() => refuseSkin()} />}</If>}
      >
        {(src) => <Image src={src()} class="absolute inset-0" style={{ objectFit: "cover" }} fadeDuration={240} onError={backdropFailed} />}
      </If>
      <If when={backdropSource() || skinGround()}>
        <View class="absolute inset-0 bg-background" style={{ opacity: veilPercent() / 100 }} />
      </If>
    </View>
  );
}

function refuseSkin() {
  const shown = untracked(shownTalariSkin);
  if (shown) refuseSkinGround(shown.skin.id);
}

/** The open conversation's agent's color, which a skin's shader reads as `accent` (tracked where it is read). */
function accent(): string {
  const tone = profileTone(chatProfile() ?? defaultProfile() ?? "default");
  const color = parseColor(token(`profile-${tone}` as Parameters<typeof token>[0]) as string);
  return color ? hex(color) : "#7f7f7f";
}

// A skin's shader stands still while Talari is not the active app, and with Reduce Motion.
const still = () => lifecycle() !== "active" || reduceMotion();

/**
 * A skin's background filling its box, over its color; `still` holds it as it is now (a tile's preview). `onRefused`
 * hears the GPU refuse its shader.
 */
export function SkinGround(props: { background: SkinBackground; still?: boolean; onRefused?: () => void }) {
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
    const all: Record<string, ShaderUniform> = { day: clock.day, season: clock.season, activity, dark: clock.dark, accent: accent() };
    return Object.fromEntries(Object.entries(all).filter(([name]) => declared.has(name)));
  };
  const paused = () => props.still || still();
  const fill = () => ({ backgroundColor: props.background.color ?? undefined });
  const kind = () => props.background.kind;
  return (
    <View class="absolute inset-0" style={fill()}>
      <If when={kind() === "shader" ? props.background.source : null}>
        {(source) => (
          <Shader
            source={source()}
            uniforms={uniforms(source())}
            paused={paused()}
            renderScale={0.5}
            frameRate={props.background.frameRate}
            onError={() => props.onRefused?.()}
            class="absolute inset-0"
          />
        )}
      </If>
      <If when={kind() === "image" ? remote(props.background.src) : null}>
        {(src) => (
          <If when={props.background.effect} else={<Image src={src()} class="absolute inset-0" style={{ objectFit: "cover" }} fadeDuration={240} />}>
            {(effect) => (
              <ShaderEffect source={effect()} uniforms={uniforms(effect())} paused={paused()} class="absolute inset-0">
                <Image src={src()} class="absolute inset-0" style={{ objectFit: "cover" }} fadeDuration={240} />
              </ShaderEffect>
            )}
          </If>
        )}
      </If>
      <If when={kind() === "video" ? remote(props.background.src) : null}>
        {(src) => <Video src={src()} muted repeat paused={paused()} class="absolute inset-0" style={{ objectFit: "cover" }} />}
      </If>
    </View>
  );
}

// The shipped skins have no folder of their own: their pictures and videos come from https only.
const remote = (src: string | null) => (src?.startsWith("https://") ? src : null);
