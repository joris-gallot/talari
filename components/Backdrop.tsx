// The main window's ground under the veil of the theme's background (DESIGN.md, Foundations, Material): the picture
// the user picked, else the Talari skin's background, a color, a picture, a video or a shader, else with Frosted Glass
// the desktop the system blurs behind the window.
import { createAnimatedValue, Easing, effect, Image, type JSX, reduceMotion, Shader, ShaderEffect, type ShaderUniform, signal, token, untracked, Video, View } from "nsh";
import { hex, parseColor } from "../gateway/color";
import { declaredUniforms, type SkinBackground } from "../gateway/skin-format";
import { shownTalariSkin } from "../store/appearance";
import { backdropDotted, backdropFailed, backdropSource, drawnUntreated, refuseSkinGround, skinGround, veilPercent, windowGlass } from "../store/backdrop";
import { chatProfile } from "../store/chat";
import { defaultProfile, profileTone } from "../store/profiles";
import { shaderClock } from "../store/skins";
import { shaderStir } from "../store/stir";
import { inFront } from "../store/workspace";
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
        {(src) => (
          <Each of={[{ src: src(), dotted: backdropDotted() }]} key={(picture) => `${picture.src}\n${picture.dotted}`}>
            {(picture) => <UserPicture src={picture().src} dotted={picture().dotted} />}
          </Each>
        )}
      </If>
      <If when={backdropSource() || skinGround() || windowGlass()}>
        <View class="absolute inset-0 bg-background" style={{ opacity: veilPercent() / 100 }} />
      </If>
    </View>
  );
}

const pictureDots = { halftone: { cell: 3.5 }, fade: { from: 0.3, to: 0.88 } };

/** The picture the user picked, as it is, or in dots fading into the theme's background. */
function UserPicture(props: { src: string; dotted: boolean }) {
  const loaded = signal(false);
  return (
    <Treated halftone={props.dotted ? pictureDots.halftone : null} fade={props.dotted ? pictureDots.fade : null} ready={loaded()} moving={false}>
      {/* Until the picture is read, the dots draw nothing over the theme's background. */}
      <View class="absolute inset-0 bg-background" />
      <Image
        src={props.src}
        class="absolute inset-0"
        style={{ objectFit: "cover" }}
        fadeDuration={props.dotted ? 0 : 240}
        onLoad={() => loaded.set(true)}
        onError={backdropFailed}
      />
    </Treated>
  );
}

/**
 * Its children drawn through Talari's treatment (skins/wgsl.ts) when `halftone` or `fade` asks, else as they are, on
 * `paper` (the theme's background unless given). `moving`: what it holds moves, so it draws each frame; else it draws
 * when what it reads changes, `ready` once its picture loads.
 */
function Treated(props: {
  halftone: SkinBackground["halftone"];
  fade: SkinBackground["fade"];
  paper?: string;
  ready: boolean;
  moving: boolean;
  children: JSX.Element;
}) {
  const on = () => !!(props.halftone || props.fade);
  const uniforms = (): Record<string, ShaderUniform> => ({
    paper: shaderColor(props.paper ?? (token("background") as string), "#808080"),
    cell: props.halftone?.cell ?? 0,
    fade_from: props.fade?.from ?? 0,
    fade_to: props.fade?.to ?? 0,
    ready: props.ready ? 1 : 0,
  });
  return (
    <ShaderEffect source={on() ? treatment : undefined} uniforms={on() ? uniforms() : {}} paused={!props.moving} class="absolute inset-0">
      {props.children}
    </ShaderEffect>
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
const still = () => !inFront() || reduceMotion();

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
  const untreated = () => drawnUntreated(props.background);
  const halftone = () => (untreated() ? null : props.background.halftone);
  const fade = () => (untreated() ? null : props.background.fade);
  const treated = () => !!(halftone() || fade());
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
      <Treated
        halftone={halftone()}
        fade={fade()}
        paper={props.paper}
        ready={loaded() === props.background.src}
        moving={moving()}
      >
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
      </Treated>
    </View>
  );
}
