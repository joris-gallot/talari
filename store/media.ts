// Images of stored messages, read back from the gateway once each and kept by agent and path for the app's run.
import type { Agent } from "../gateway/agent";
import { agentApi, onGatewayForgotten } from "./connection";
import { keyed, keyOfGateway, load, type Loaded } from "./keyed";

/** A stored image: loading, a URL an `Image` shows, or failed. */
export type StoredImage = Loaded<{ url: string }>;

const images = keyed<StoredImage>();
// The images whose read is queued for after the binding that asked: one each.
const queued = new Set<string>();

/** The image `agent` stored at `path`, reading it the first time it is asked for (tracked where it is read). */
export function storedImage(agent: Agent, path: string): StoredImage {
  const key = `${agent}\n${path}`;
  const known = images.get(key);
  if (known || queued.has(key)) return known ?? { state: "loading" };
  queued.add(key);
  queueMicrotask(() => {
    queued.delete(key);
    if (images.get(key)) return;
    const api = agentApi(agent);
    if (!api) return images.put(key, { state: "failed" });
    void load(images, key, async () => ({ url: objectUrlOf(await api.media(path)) }));
  });
  return { state: "loading" };
}

/** A base64 `data:` URL as an object URL an `Image` shows. */
export function objectUrlOf(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  const type = dataUrl.slice(5, dataUrl.indexOf(";"));
  const bytes = Buffer.from(dataUrl.slice(comma + 1), "base64");
  return URL.createObjectURL(new Blob([bytes], { type }));
}

// A gateway forgotten, its images go.
onGatewayForgotten((gateway) => {
  const gone = keyOfGateway(gateway);
  for (const [key, image] of Object.entries(images.all())) if (gone(key) && image.state === "ready") URL.revokeObjectURL(image.url);
  images.drop(gone);
});
