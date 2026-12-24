import { expect, test } from "nsh/test";
import { ageLabel } from "./sessions";

test("a row's age reads like the Hermes sidebar's", () => {
  const now = Date.UTC(2026, 11, 24, 12);
  const ago = (ms: number) => ageLabel(now - ms, now);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  expect(ago(20_000)).toBe("now");
  expect(ago(5 * minute)).toBe("5m");
  expect(ago(14 * hour)).toBe("14h");
  expect(ago(day)).toBe("1d");
  expect(ago(6 * day)).toBe("6d");
  expect(ago(14 * day)).toBe("2w");
  expect(ago(45 * day)).toBe("1mo");
  expect(ago(400 * day)).toBe("1y");
  expect(ageLabel(now + minute, now)).toBe("now");
});
