// Images of stored messages, read back from the gateway once each and kept by profile and path for the app's run.
import { gatewayApi, onGatewayForgotten } from "./connection";
import { keyed } from "./keyed";

/** A stored image: loading, a URL an `Image` shows, or failed. */
export type StoredImage = { state: "loading" } | { state: "ready"; url: string } | { state: "failed" };

const images = keyed<StoredImage>();

/** The image `profile` stored at `path`, reading it the first time it is asked for (tracked where it is read). */
export function storedImage(profile: string | null, path: string): StoredImage {
  const key = `${profile ?? ""}\n${path}`;
  const known = images.get(key);
  if (known) return known;
  queueMicrotask(() => void load(key, profile, path));
  return { state: "loading" };
}

async function load(key: string, profile: string | null, path: string) {
  if (images.get(key)) return;
  const api = gatewayApi(profile);
  images.put(key, { state: "loading" });
  if (!api) return images.put(key, { state: "failed" });
  const latest = images.read(key);
  try {
    const data = await api.media(path);
    // Read for a gateway since forgotten: not this one's.
    if (latest()) images.put(key, { state: "ready", url: objectUrlOf(data) });
  } catch {
    if (latest()) images.put(key, { state: "failed" });
  }
}

/** A base64 `data:` URL as an object URL an `Image` shows. */
export function objectUrlOf(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  const type = dataUrl.slice(5, dataUrl.indexOf(";"));
  const bytes = Buffer.from(dataUrl.slice(comma + 1), "base64");
  return URL.createObjectURL(new Blob([bytes], { type }));
}

// Another gateway's images are not this one's, even at the same path.
onGatewayForgotten(() => {
  for (const image of Object.values(images.all())) if (image.state === "ready") URL.revokeObjectURL(image.url);
  images.clear();
});
