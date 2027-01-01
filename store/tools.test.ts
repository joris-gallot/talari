import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway, agentOf } from "./connection";
import { installProviderSetup, loadToolsetProviders, pickProvider, pickToolModel, saveProviderKeys, toolsetProviders } from "./tools";

let active: string | null = null;
let falKey = false;
let installed = false;
let actionReads = 0;
const config = () => ({
  has_category: true,
  active_provider: active,
  providers: [
    { name: "FAL.ai", badge: "paid", tag: "flux", env_vars: [{ key: "FAL_KEY", prompt: "FAL API key", is_set: falKey }], status: falKey ? "ready" : "needs_keys" },
    { name: "Local", badge: "free", tag: "here", env_vars: [], post_setup: "local_diffusion", status: installed ? "ready" : "needs_setup" },
  ],
});
const rest = scriptedRest((method, url) => {
  if (url.includes("/image_gen/config")) return [200, config()];
  if (method === "PUT" && url.includes("/image_gen/provider")) {
    const sent = rest.sent.at(-1)?.body as { provider: string };
    if (sent.provider === "Gone") return [400, { detail: "Unknown provider 'Gone' for toolset 'image_gen'" }];
    active = sent.provider;
    return [200, { ok: true }];
  }
  if (method === "PUT" && url.includes("/image_gen/env")) {
    falKey = true;
    return [200, { ok: true }];
  }
  if (url.includes("/image_gen/models")) return [200, { has_models: active === "FAL.ai", models: [{ id: "flux" }, { id: "banana" }], current: null, default: "flux" }];
  if (method === "PUT" && url.includes("/image_gen/model")) return [400, { detail: "Unknown model" }];
  if (method === "POST" && url.includes("/post-setup")) return [200, { ok: true, name: "tools-post-setup" }];
  if (url.includes("/api/actions/tools-post-setup/status")) {
    if (++actionReads < 2) return [200, { running: true, exit_code: null, lines: [] }];
    installed = true;
    return [200, { running: false, exit_code: 0, lines: ["Installed."] }];
  }
  return [200, { sessions: [], total: 0 }];
});
const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(false));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

const settled = async () => {
  for (let i = 0; i < 50 && toolsetProviders(agentOf("work"), "image_gen")?.state !== "ready"; i++) await new Promise((r) => setTimeout(r, 1));
};

test("a provider picked, then its key saved, reads back ready with its models, each change on the agent's profile", async () => {
  loadToolsetProviders(agentOf("work"), ["image_gen"]);
  await settled();
  expect(toolsetProviders(agentOf("work"), "image_gen")).toMatchObject({ state: "ready", setup: { active: null }, models: null });

  await pickProvider(agentOf("work"), "image_gen", "FAL.ai");
  const picked = toolsetProviders(agentOf("work"), "image_gen");
  expect(picked).toMatchObject({ picking: null, setup: { active: "FAL.ai" } });
  expect(picked?.state === "ready" && picked.setup?.providers[0].status).toBe("needs_keys");
  expect(rest.sent.find((r) => r.url.includes("/provider"))).toMatchObject({ method: "PUT", body: { provider: "FAL.ai" } });
  expect(rest.sent.find((r) => r.url.includes("/provider"))?.url).toContain("profile=work");

  expect(await saveProviderKeys(agentOf("work"), "image_gen", { FAL_KEY: "  " })).toBe(false);
  expect(await saveProviderKeys(agentOf("work"), "image_gen", { FAL_KEY: "k-123" })).toBe(true);
  expect(rest.sent.find((r) => r.url.includes("/env"))?.body).toEqual({ env: { FAL_KEY: "k-123" } });
  const ready = toolsetProviders(agentOf("work"), "image_gen");
  expect(ready?.state === "ready" && ready.setup?.providers[0].status).toBe("ready");
  expect(ready).toMatchObject({ models: { current: "flux" }, busy: null, error: null });
});

test("a refused pick or model shows the gateway's reason, and the model put back", async () => {
  await pickProvider(agentOf("work"), "image_gen", "Gone");
  expect(toolsetProviders(agentOf("work"), "image_gen")).toMatchObject({ picking: null, setup: { active: "FAL.ai" }, error: { at: "list" } });
  const refused = toolsetProviders(agentOf("work"), "image_gen");
  expect(refused?.state === "ready" && refused.error?.message).toContain("Unknown provider");

  await pickToolModel(agentOf("work"), "image_gen", "banana");
  expect(toolsetProviders(agentOf("work"), "image_gen")).toMatchObject({ models: { current: "flux" }, error: { at: "model" } });
});

test("a provider's setup is followed until Hermes is done, then reads ready", async () => {
  await pickProvider(agentOf("work"), "image_gen", "Local");
  const installing = installProviderSetup(agentOf("work"), "image_gen", "local_diffusion");
  expect(toolsetProviders(agentOf("work"), "image_gen")).toMatchObject({ busy: "install" });
  await installing;
  const done = toolsetProviders(agentOf("work"), "image_gen");
  expect(done).toMatchObject({ busy: null, error: null, setup: { active: "Local" } });
  expect(done?.state === "ready" && done.setup?.providers[1].status).toBe("ready");
  expect(rest.sent.find((r) => r.url.includes("/post-setup"))?.body).toEqual({ key: "local_diffusion" });
});
