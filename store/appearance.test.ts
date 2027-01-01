import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { ScriptedGateway } from "../gateway/scripted";
import { shownSkin, skinScheme, themeTokens } from "./appearance";
import { chromePercent, groundPictured, setChrome, setVeil, skinEmblem, skinGround, veilPercent } from "./backdrop";
import { chatAgent, setChatAgent } from "./chat";
import { adoptGateway, agentOf, removeGateway } from "./connection";
import { profileList } from "./profiles";
import { setPreference } from "./settings";

const slate = { name: "slate", colors: { status_bar_bg: "#151C2F", banner_text: "#c9d1d9", ui_accent: "#7eb8f6" } };
const warm = { name: "warm-lightmode", colors: { status_bar_bg: "#F5F0E8", banner_text: "#2C1810", ui_accent: "#8B4513" } };

const gateway = new ScriptedGateway((method) =>
  method === "profiles.list" ? { result: { profiles: [{ name: "default", is_default: true }, { name: "work" }] } } : { result: {} },
);
gateway.push({
  jsonrpc: "2.0",
  method: "event",
  params: { type: "gateway.ready", payload: { skin_profile: "default", skin: slate, profile_skins: { work: { ...warm, profile: "work" } } } },
});
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");

async function waitFor(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

test("Talari's own theme shows until Hermes Skin is picked, then the open conversation's agent's skin", async () => {
  await waitFor(() => profileList().length === 2);
  expect(shownSkin()).toBe(null);
  setPreference("theme", "hermes");
  expect(chatAgent()).toBe(agentOf("default"));
  expect(shownSkin()?.name).toBe("slate");
  expect(skinScheme()).toBe("dark");
  setChatAgent(agentOf("work"));
  expect(shownSkin()?.name).toBe("warm-lightmode");
  expect(skinScheme()).toBe("light");
});

test("a skin change reaches the agent it names, and Hermes' stock skin shows Talari's theme", async () => {
  gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "skin.changed", payload: { ...slate, name: "night", profile: "work" } } });
  await waitFor(() => shownSkin()?.name === "night");
  gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "skin.changed", payload: { name: "default", colors: {}, profile: "work" } } });
  await waitFor(() => shownSkin() === null);
});

test("a Talari skin shows its palette, and its background under the skin's veil while no picture is set", () => {
  setPreference("theme", "skin:plume");
  expect(shownSkin()?.name).toBe("Plume");
  expect(skinScheme()).toBe(null);
  expect(themeTokens("skin:plume").background).not.toBe(themeTokens("talari").background);
  expect(skinGround()?.kind).toBe("shader");
  expect(groundPictured()).toBe(false);
  expect(skinEmblem()?.src.startsWith("assets/")).toBe(false);
  expect(veilPercent()).toBe(0);
  setVeil(30, true);
  expect(veilPercent()).toBe(30);
  setPreference("veil", null);
  setPreference("backdrop", "backdrop-1.jpg");
  expect(skinGround()).toBe(null);
  expect(groundPictured()).toBe(true);
  expect(veilPercent()).toBe(60);
  setPreference("backdrop", null);
  // A skin Talari no longer has leaves its own theme.
  setPreference("theme", "skin:gone");
  expect(shownSkin()).toBe(null);
  expect(skinGround()).toBe(null);
  expect(groundPictured()).toBe(false);
  setPreference("theme", "hermes");
});

test("a shipped skin's pictures come from the app", () => {
  setPreference("theme", "skin:rivage");
  const ground = skinGround();
  const pictured = groundPictured();
  setPreference("theme", "hermes");
  expect(ground?.kind).toBe("image");
  expect(pictured).toBe(true);
  expect(ground?.src && !ground.src.startsWith("assets/")).toBeTruthy();
  expect(ground?.halftone).toEqual({ cell: 3.5 });
});

test("removing the last gateway forgets the skins", async () => {
  setChatAgent(agentOf("default"));
  await waitFor(() => shownSkin()?.name === "slate");
  await removeGateway("http://127.0.0.1:9");
  expect(shownSkin()).toBe(null);
  setPreference("theme", "talari");
});

test("the sidebar and bar's wash follows its slider, kept once let go, 20% until then", () => {
  expect(chromePercent()).toBe(20);
  setChrome(10, false);
  expect(chromePercent()).toBe(10);
  setChrome(0, true);
  expect(chromePercent()).toBe(0);
  setPreference("chrome", null);
  expect(chromePercent()).toBe(20);
});
