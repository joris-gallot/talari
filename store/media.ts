// Images of stored messages, read back from the gateway once each and kept by path for the app's run.
import { signal } from "nsh";
import { gatewayApi } from "./connection";

/** A stored image: loading, a URL an `Image` shows, or failed. */
export type StoredImage = { state: "loading" } | { state: "ready"; url: string } | { state: "failed" };

const images = signal<Record<string, StoredImage>>({});

/** The image stored at `path`, reading it the first time it is asked for (tracked where it is read). */
export function storedImage(path: string): StoredImage {
  const known = images()[path];
  if (known) return known;
  queueMicrotask(() => void load(path));
  return { state: "loading" };
}

async function load(path: string) {
  if (images()[path]) return;
  const api = gatewayApi();
  set(path, { state: "loading" });
  if (!api) return set(path, { state: "failed" });
  try {
    set(path, { state: "ready", url: objectUrlOf(await api.media(path)) });
  } catch {
    set(path, { state: "failed" });
  }
}

/** A base64 `data:` URL as an object URL an `Image` shows. */
export function objectUrlOf(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  const type = dataUrl.slice(5, dataUrl.indexOf(";"));
  const bytes = Buffer.from(dataUrl.slice(comma + 1), "base64");
  return URL.createObjectURL(new Blob([bytes], { type }));
}

function set(path: string, image: StoredImage) {
  images.update((all) => ({ ...all, [path]: image }));
}
