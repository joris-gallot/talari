// Images of stored messages, read back from the gateway once each and kept by profile and path for the app's run.
import { signal } from "nsh";
import { gatewayApi, onGatewayForgotten } from "./connection";

/** A stored image: loading, a URL an `Image` shows, or failed. */
export type StoredImage = { state: "loading" } | { state: "ready"; url: string } | { state: "failed" };

const images = signal<Record<string, StoredImage>>({});

/** The image `profile` stored at `path`, reading it the first time it is asked for (tracked where it is read). */
export function storedImage(profile: string | null, path: string): StoredImage {
  const key = `${profile ?? ""}\n${path}`;
  const known = images()[key];
  if (known) return known;
  queueMicrotask(() => void load(key, profile, path));
  return { state: "loading" };
}

async function load(key: string, profile: string | null, path: string) {
  if (images()[key]) return;
  const api = gatewayApi(profile);
  set(key, { state: "loading" });
  if (!api) return set(key, { state: "failed" });
  try {
    set(key, { state: "ready", url: objectUrlOf(await api.media(path)) });
  } catch {
    set(key, { state: "failed" });
  }
}

/** A base64 `data:` URL as an object URL an `Image` shows. */
export function objectUrlOf(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  const type = dataUrl.slice(5, dataUrl.indexOf(";"));
  const bytes = Buffer.from(dataUrl.slice(comma + 1), "base64");
  return URL.createObjectURL(new Blob([bytes], { type }));
}

function set(key: string, image: StoredImage) {
  images.update((all) => ({ ...all, [key]: image }));
}

// Another gateway's images are not this one's, even at the same path.
onGatewayForgotten(() => {
  for (const image of Object.values(images())) if (image.state === "ready") URL.revokeObjectURL(image.url);
  images.set({});
});
