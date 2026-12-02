import { describe, expect, test } from "bun:test";
import { parseArgs, runArgs } from "./args.ts";
import { WATCH_ENV, watchCommand, watchEnv } from "./watch.ts";

describe("watchCommand", () => {
  const bun = "/somewhere/bin/bun";
  const script = "/repo/cli/aoc.ts";

  /** The command line `bun aoc <typed>` turns into when it starts watching. */
  function commandFor(typed: string[], day: number): string[] {
    const command = parseArgs(typed);
    if (command.kind !== "run") throw new Error("expected a run command");
    return watchCommand(bun, script, runArgs({ ...command, day }));
  }

  test("runs the same bun, watching, without wiping the terminal", () => {
    const command = commandFor(["3", "-w"], 3);
    expect(command[0]).toBe(bun);

    // Bun's own flags have to come before the script to be Bun's.
    const bunFlags = command.slice(1, command.indexOf(script));
    expect(bunFlags).toContain("--watch");
    expect(bunFlags).toContain("--no-clear-screen");
  });

  test("forwards the run, minus the watch flag in every spelling", () => {
    for (const typed of [
      ["3", "-w", "-p", "2", "-e"],
      ["3", "--watch", "--part=2", "--example"],
      ["-ewp2", "3"],
    ]) {
      const command = commandFor(typed, 3);
      const forwarded = command.slice(command.indexOf(script) + 1);

      expect(forwarded).not.toContain("--watch");
      expect(forwarded).not.toContain("-w");
      // What is left is the same run, so the child does not watch again.
      expect(parseArgs(forwarded)).toEqual({
        kind: "run",
        day: 3,
        part: 2,
        mode: "examples",
        watch: false,
      });
    }
  });

  test("spells out the day that was chosen, and keeps the order given", () => {
    // `bun aoc -w` with no day: the default was resolved to 12 by the caller.
    expect(commandFor(["-w", "-i"], 12).slice(-2)).toEqual(["12", "--input"]);
    expect(watchCommand(bun, script, ["7", "--part", "1"]).slice(-4)).toEqual([
      script,
      "7",
      "--part",
      "1",
    ]);
  });
});

describe("watchEnv", () => {
  test("marks the child as watched, so it does not start another watcher", () => {
    expect(watchEnv({})[WATCH_ENV]).toBe("1");
    expect(watchEnv({ [WATCH_ENV]: "0" })[WATCH_ENV]).toBe("1");
  });

  test("passes everything else through, dropping unset values", () => {
    expect(
      watchEnv({ PATH: "/bin", AOC_YEAR: "2026", GONE: undefined }),
    ).toEqual({ PATH: "/bin", AOC_YEAR: "2026", [WATCH_ENV]: "1" });
  });
});
