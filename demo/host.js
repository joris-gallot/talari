// The page's host of the web demo (nsh.json `web.host`). Framed by talari.dev, on its own origin, the app's
// `host.post`s go up to the page as `{ name, data }` messages, and the page's `talari.*` messages come down as events.
// The frame's query (`?theme=rivage&conversation=new`) is the app's `host.params`, read from `#nsh-params` after this runs.
export function createHost(player) {
  // Headless tests run this without a browser around it: no page, nothing to tell.
  if (typeof window === "undefined") return { call: refuse, post() {} };
  if (location.search && !document.getElementById("nsh-params")) {
    const params = document.createElement("script");
    params.type = "application/json";
    params.id = "nsh-params";
    params.textContent = JSON.stringify(Object.fromEntries(new URLSearchParams(location.search)));
    document.head.append(params);
  }
  const page = window.parent === window ? null : window.parent;
  addEventListener("message", (event) => {
    if (!page || event.source !== page || event.origin !== location.origin) return;
    const { name, data } = event.data ?? {};
    if (typeof name === "string" && name.startsWith("talari.")) player.hostEvent(name, data ?? null);
  });
  return {
    call: refuse,
    post(name, data) {
      page?.postMessage({ name, data }, location.origin);
    },
  };
}

function refuse(name) {
  throw new Error(`host: the page answers no call named ${name}`);
}
