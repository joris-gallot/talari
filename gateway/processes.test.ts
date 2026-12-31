import { expect, test } from "nsh/test";
import { backgroundProcesses, runtimeOf, stopRefusal } from "./processes";

test("the processes listed read running first, then the newest, each with how it ended and its output's end", () => {
  const processes = backgroundProcesses({
    processes: [
      { session_id: "proc_a", command: "make", status: "exited", uptime_seconds: 30, exit_code: 2, completion_reason: "exited", output_preview: "Error 2" },
      { session_id: "proc_b", command: "npm run dev", cwd: "/w", pid: 41, status: "running", uptime_seconds: 90, output_preview: "ready", output_tail: "compiled\nready" },
      { session_id: "proc_c", command: "sleep 9", status: "exited", uptime_seconds: 10, exit_code: -15, completion_reason: "killed" },
      { command: "no id" },
    ],
  });
  expect(processes.map((process) => process.id)).toEqual(["proc_b", "proc_c", "proc_a"]);
  expect(processes[0]).toEqual({ id: "proc_b", command: "npm run dev", cwd: "/w", pid: 41, running: true, uptime: 90, exitCode: null, stopped: false, output: "compiled\nready" });
  expect(processes[1]).toMatchObject({ running: false, exitCode: -15, stopped: true });
  expect(processes[2]).toMatchObject({ running: false, exitCode: 2, stopped: false, output: "Error 2" });
  expect(backgroundProcesses(null)).toEqual([]);
});

test("a stop says why it did not go, and how long a process ran reads short", () => {
  expect(stopRefusal({ status: "killed" })).toBeNull();
  expect(stopRefusal({ status: "already_exited" })).toBeNull();
  expect(stopRefusal({ status: "not_found" })).toBe("This process is not there anymore.");
  expect(stopRefusal({ status: "error", error: "Kill incomplete" })).toBe("The process could not be stopped. Kill incomplete");
  expect(stopRefusal({})).toBe("The process could not be stopped.");
  expect([runtimeOf(42), runtimeOf(180), runtimeOf(3600), runtimeOf(3900)]).toEqual(["42s", "3m", "1h", "1h 5m"]);
});
