// An entry for components/SkinCard.test.tsx: a reply's skin cards, a scripted gateway serving the agent's picture, and
// the draft they write to.
import { mount, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway } from "../store/connection";
import { restoreSkins } from "../store/skins";
import { draftText } from "../store/composer";
import { currentPreferences } from "../store/settings";
import { SkinCard } from "./SkinCard";

const tide = {
  format: "talari-skin/1",
  id: "tide",
  name: "Tide",
  author: "Hermes",
  palette: { light: { background: "#eef3f4", primary: "#1f8a70" }, dark: { background: "#070b12", primary: "#5ee0b0" } },
  background: { kind: "color", color: "#0b1a24" },
};
const carrying = { ...tide, background: { kind: "image", src: "assets/tide.png" } };
// Its night variant's snow names a value it never defines.
const snow = (amount: string) => `fn shade(uv: vec2f) -> vec4f {\n  let c = sample_content(uv);\n  return vec4f(c.rgb * ${amount}, 1.0);\n}`;
const stormy = {
  ...tide,
  id: "stormy",
  name: "Stormy",
  background: { kind: "image", color: "#0b1a24", src: "https://example.com/dunes.png", effect: snow("1.0") },
  variants: [{ when: { day: "night" }, background: { effect: snow("gust") } }],
};
// The agent's cabin, and a fox it drew on magenta standing in front of it.
const painted = {
  ...tide,
  id: "painted",
  name: "Painted",
  background: {
    kind: "image",
    color: "#0b1a24",
    src: "/home/hermes/.hermes/cache/images/cabin.png",
    sprites: [{ src: "/home/hermes/.hermes/cache/images/fox.png", at: [0.3, 0.9], key: "#ff00ff" }],
  },
};

// A PNG of one pixel, the agent's picture.
const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const rest = scriptedRest((_method, url) =>
  url.includes("/api/fs/read-data-url") && /cabin|fox/.test(url) ? [200, { dataUrl: `data:image/png;base64,${pixel}` }] : [404, { detail: "File not found" }],
);
const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(false));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

void restoreSkins();

mount(() => (
  <Window id="main">
    <View class="flex-1 bg-background">
      <View class="gap-4 p-6">
        <SkinCard card="r1:0" code="{" open />
        <View testID="tide">
          <SkinCard card="r1:1" code={JSON.stringify(tide, null, 2)} open={false} />
        </View>
        <View testID="carrying">
          <SkinCard card="r1:2" code={JSON.stringify(carrying)} open={false} />
        </View>
        <View testID="stormy">
          <SkinCard card="r1:4" code={JSON.stringify(stormy)} open={false} />
        </View>
        <View testID="painted">
          <SkinCard card="r1:3" code={JSON.stringify(painted)} open={false} />
        </View>
        <Text testID="theme">{currentPreferences().theme}</Text>
        <Text testID="draft">{draftText()}</Text>
      </View>
    </View>
  </Window>
));
