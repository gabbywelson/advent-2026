import { describe, expect, test } from "bun:test";
import { watchCommand } from "./watch.ts";

describe("watchCommand", () => {
  test("re-runs the script under bun --watch without clearing the screen", () => {
    expect(
      watchCommand("/bin/bun", "/repo/cli/aoc.ts", ["3", "--example"]),
    ).toEqual([
      "/bin/bun",
      "--watch",
      "--no-clear-screen",
      "/repo/cli/aoc.ts",
      "3",
      "--example",
    ]);
  });
});
