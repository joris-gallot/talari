import { expect, test } from "nsh/test";
import { admittedMessage, emptyQueue, queuedLine, queuedOf, withQueued } from "./queue";

test("the queue is the pending messages waiting their turn or handed to the running one, oldest first", () => {
  const queued = queuedOf([
    { admission_id: "a3", status: "queued", sequence: 3, text: "Then deploy", controls: ["steer", "send_next", "replace"] },
    { admission_id: "a1", status: "started", sequence: 1, text: "Running now" },
    { admission_id: "a2", status: "started", sequence: 2, text: "And the logs", steering: true, controls: ["steer"] },
    { admission_id: "a4", status: "queued", sequence: 4, text: "A reminder", display_kind: "hidden" },
    { admission_id: "a5", status: "unknown", sequence: 5, text: "Lost" },
    { status: "queued", sequence: 6, text: "No admission" },
  ]);
  expect(queued?.map((m) => [m.admission, m.text, m.steering])).toEqual([
    ["a2", "And the logs", true],
    ["a3", "Then deploy", false],
  ]);
  // A message handed to the turn offers nothing but its wait.
  expect(queued?.[0]).toMatchObject({ steer: false, sendNow: false, edit: false });
  expect(queued?.[1]).toMatchObject({ steer: true, sendNow: true, edit: true });
});

test("an owner that lists no controls still lets a queued message be removed and edited", () => {
  expect(queuedOf([{ admission_id: "a1", status: "queued", text: "Later" }])?.[0]).toMatchObject({ steer: false, sendNow: false, edit: true });
});

test("no pending list says nothing of the queue, an empty one empties it", () => {
  expect(queuedOf(undefined)).toBe(undefined);
  expect(queuedOf([])).toEqual([]);
});

test("a queued message's attachments are counted after its text", () => {
  const [message] = queuedOf([{ admission_id: "a1", status: "queued", text: "Look at these\n@file:/srv/a.log\n@image:/tmp/b.png" }])!;
  expect(message.attachments).toBe(2);
  expect(queuedLine(message)).toBe("Look at these (2 attachments)");
  expect(queuedLine(admittedMessage("a2", "", 1))).toBe("1 attachment");
  expect(queuedLine(admittedMessage("a3", "Two\nlines", 0))).toBe("Two lines");
});

test("a message just admitted joins the queue once, whether Hermes listed it first or not", () => {
  const admitted = admittedMessage("a1", "Then deploy", 0);
  const once = withQueued(emptyQueue, admitted);
  expect(once.messages.map((m) => m.admission)).toEqual(["a1"]);
  expect(withQueued(once, admitted)).toBe(once);
});
