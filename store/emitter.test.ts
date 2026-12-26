import { expect, test } from "nsh/test";
import { emitter } from "./emitter";

test("listeners hear each news until they stop", () => {
  const news = emitter<[text: string]>();
  const heard: string[] = [];
  const stop = news.on((text) => heard.push(text));
  news.emit("one");
  stop();
  news.emit("two");
  expect(heard).toEqual(["one"]);
});

test("in turn, each listener is awaited before the next", async () => {
  const news = emitter<[], Promise<void> | void>();
  const order: string[] = [];
  news.on(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    order.push("slow");
  });
  news.on(() => void order.push("quick"));
  await news.emitInTurn();
  expect(order).toEqual(["slow", "quick"]);
});
