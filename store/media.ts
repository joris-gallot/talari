// Images of stored messages, read back from the gateway once each and kept by path for the app's run.
import { signal } from "nsh";
import { SessionsApi } from "../gateway/sessions-api";
import { connectionSettings } from "./connection";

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
  const settings = connectionSettings();
  set(path, { state: "loading" });
  if (!settings) return set(path, { state: "failed" });
  try {
    const dataUrl = await new SessionsApi(settings.origin, settings.token).media(path);
    const comma = dataUrl.indexOf(",");
    const type = dataUrl.slice(5, dataUrl.indexOf(";"));
    const bytes = Buffer.from(dataUrl.slice(comma + 1), "base64");
    set(path, { state: "ready", url: URL.createObjectURL(new Blob([bytes], { type })) });
  } catch {
    set(path, { state: "failed" });
  }
}

function set(path: string, image: StoredImage) {
  images.update((all) => ({ ...all, [path]: image }));
}
