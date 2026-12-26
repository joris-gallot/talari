import { expect, test } from "nsh/test";
import { parseAddress, profileSessionsUrl, routedParams, socketUrl, withProfile } from "./protocol";

test("addresses are read as an http origin", () => {
  expect(parseAddress("http://127.0.0.1:19120/")).toEqual({ ok: true, origin: "http://127.0.0.1:19120" });
  expect(parseAddress("  localhost:9120 ")).toEqual({ ok: true, origin: "http://localhost:9120" });
  expect(parseAddress("wss://hermes.example.com/webapp")).toEqual({ ok: true, origin: "https://hermes.example.com" });
});

test("unusable addresses say why", () => {
  expect(parseAddress("")).toEqual({ ok: false, reason: "empty" });
  expect(parseAddress("ftp://host")).toEqual({ ok: false, reason: "scheme" });
  expect(parseAddress("http://")).toEqual({ ok: false, reason: "invalid" });
});

test("the socket URL carries the token encoded", () => {
  expect(socketUrl("http://127.0.0.1:19120", "a+b/c")).toBe("ws://127.0.0.1:19120/api/ws?token=a%2Bb%2Fc");
  expect(socketUrl("https://h.example", "t")).toBe("wss://h.example/api/ws?token=t");
});

test("a profile scopes the routes, the gateway's own needing none", () => {
  expect(withProfile("http://gw/api/sessions/s1", "my bot")).toBe("http://gw/api/sessions/s1?profile=my%20bot");
  expect(withProfile("http://gw/api/sessions?limit=1", "work")).toBe("http://gw/api/sessions?limit=1&profile=work");
  expect(withProfile("http://gw/api/sessions/s1", null)).toBe("http://gw/api/sessions/s1");
});

test("the list of every profile asks for all of them, or one", () => {
  expect(profileSessionsUrl("http://gw", 0, 100, "listed", null)).toContain("/api/profiles/sessions?limit=100&offset=0&min_messages=1&archived=exclude&order=recent&exclude_sources=");
  expect(profileSessionsUrl("http://gw", 0, 100, "listed", null).endsWith("&profile=all")).toBe(true);
  expect(profileSessionsUrl("http://gw", 100, 50, "archived", "my bot")).toContain("archived=only");
  expect(profileSessionsUrl("http://gw", 100, 50, "archived", "my bot").endsWith("&profile=my%20bot")).toBe(true);
});

test("session verbs name their profile, the socket's own verbs never", () => {
  expect(routedParams("prompt.submit", { text: "Hi" }, "default")).toEqual({ text: "Hi", profile: "default" });
  expect(routedParams("profiles.list", {}, "work")).toEqual({});
  expect(routedParams("session.create", {}, null)).toEqual({});
});
