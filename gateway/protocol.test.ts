import { expect, test } from "nsh/test";
import { parseAddress, routedParams, socketUrl } from "./protocol";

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

test("session verbs name their profile, the socket's own verbs never", () => {
  expect(routedParams("prompt.submit", { text: "Hi" }, "default")).toEqual({ text: "Hi", profile: "default" });
  expect(routedParams("profiles.list", {}, "work")).toEqual({});
  expect(routedParams("session.create", {}, null)).toEqual({});
});
