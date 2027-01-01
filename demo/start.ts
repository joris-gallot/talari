// The web demo's start: the gateway played in the page becomes the connection, and the workspace opens on a
// conversation. Loaded with `import()` on the web only (App.tsx).
import { host } from "nsh";
import { GatewayClient } from "../gateway/client";
import { openConversation } from "../store/chat";
import { adoptGateway, agentOf } from "../store/connection";
import { DemoGateway, type DemoOptions } from "./gateway";
import { conversations, openingConversation } from "./scenario";

/** Where the demo's gateway says it is: no request leaves the page for it. */
export const demoOrigin = "https://demo.talari.invalid";

/**
 * Connects the app to the demo's gateway and opens the conversation `host.params.conversation` names (a stored one's
 * id, or `"new"` for an empty one), else the demo's own.
 */
export async function startDemo(options: DemoOptions = {}): Promise<DemoGateway> {
  const demo = new DemoGateway(options);
  adoptGateway(await GatewayClient.over(demo), demoOrigin, demo.fetch);
  const asked = typeof host.params.conversation === "string" ? host.params.conversation : null;
  const opening = asked === "new" ? null : (conversations.find((c) => c.id === asked) ?? conversations.find((c) => c.id === openingConversation));
  if (opening) await openConversation({ id: opening.id, agent: agentOf(opening.profile) });
  return demo;
}
