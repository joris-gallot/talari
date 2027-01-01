// Images of stored messages, read back from the gateway once each and kept by agent and path for the app's run.
import type { Agent } from "../gateway/agent";
import { objectUrlOf } from "../gateway/attachments";
import { agentScoped } from "./agent-scoped";
import { agentApi } from "./connection";
import { agentKey, keyed, load, type Loaded } from "./keyed";

/** A stored image: loading, a URL an `Image` shows, or failed. */
export type StoredImage = Loaded<{ url: string }>;

const images = keyed<StoredImage>((image) => image.state === "ready" && URL.revokeObjectURL(image.url));
// The images whose read is queued for after the binding that asked: one each.
const queued = new Set<string>();

/** The image `agent` stored at `path`, reading it the first time it is asked for (tracked where it is read). */
export function storedImage(agent: Agent, path: string): StoredImage {
  const key = agentKey(agent, path);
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

// An agent or a gateway gone, its images go.
agentScoped([images]);
