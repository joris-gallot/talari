// A Talari skin's emblem, which an empty conversation shows above its question (DESIGN.md): its picture as dots.
import { Image, reduceMotion, ShaderEffect, signal, token, View } from "nsh";
import { hex, parseColor } from "../gateway/color";
import type { SkinEmblem as Emblem } from "../gateway/skin-format";
import { emblemDots } from "../skins/wgsl";
import { inFront } from "../store/workspace";

const cell = 3;

/** The emblem, its picture hidden until read, then drawn as dots of the theme's foreground. */
export function SkinEmblem(props: { emblem: Emblem }) {
  const loaded = signal(false);
  const ink = () => {
    const color = parseColor(token("foreground") as string);
    return color ? hex(color) : "#808080";
  };
  // It stands still while Talari is not the active app, and with Reduce Motion: it then draws as its picture loads.
  const still = () => !inFront() || reduceMotion();
  return (
    <View style={{ width: props.emblem.size, height: props.emblem.size }} accessibilityElementsHidden>
      <ShaderEffect source={emblemDots} uniforms={{ ink: ink(), cell, ready: loaded() ? 1 : 0 }} paused={still()} class={`absolute inset-0 ${loaded() ? "opacity-100" : "opacity-0"}`}>
        <Image src={props.emblem.src} class="absolute inset-0" style={{ objectFit: "contain" }} fadeDuration={0} onLoad={() => loaded.set(true)} />
      </ShaderEffect>
    </View>
  );
}
