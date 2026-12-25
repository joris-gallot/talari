import { expect, test } from "nsh/test";
import { parseAddress, socketUrl, withProfile } from "./protocol";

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

test("a profile scopes the socket and the routes, the gateway's own needing none", () => {
  expect(socketUrl("http://gw", "t", "work")).toBe("ws://gw/api/ws?token=t&profile=work");
  expect(socketUrl("http://gw", "t", null)).toBe("ws://gw/api/ws?token=t");
  expect(withProfile("http://gw/api/sessions/s1", "my bot")).toBe("http://gw/api/sessions/s1?profile=my%20bot");
  expect(withProfile("http://gw/api/sessions?limit=1", "work")).toBe("http://gw/api/sessions?limit=1&profile=work");
});
