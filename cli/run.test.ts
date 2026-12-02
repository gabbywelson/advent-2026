import { afterEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pad } from "./days.ts";
import { painter } from "./format.ts";
import { type RunOptions, runDay } from "./run.ts";

/**
 * Each test writes a made-up day into its own throwaway folder (modules are
 * cached by path, so every test needs a fresh one) and runs it for real.
 * The "puzzle" is synthetic: part 1 counts the lines, part 2 counts characters.
 */
const SOLVER = `
export function part1(input: string) { return input.split("\\n").length; }
export function part2(input: string) { return input.length; }
`;

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

async function runWith(
  files: Record<string, string>,
  overrides: Partial<RunOptions> = {},
) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "aoc-run-")));
  roots.push(root);
  const day = overrides.day ?? 1;
  const dir = join(root, "days", pad(day));
  mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content);
  }

  const lines: string[] = [];
  const result = await runDay({
    root,
    year: 2026,
    day,
    mode: "all",
    paint: painter(false),
    write: (text) => lines.push(...text.split("\n")),
    ...overrides,
  });
  // Timings vary from run to run: blank them out so lines can be compared.
  const output = lines.map((line) =>
    line.replace(/\([\d.]+(µs|ms|s)\)/, "(time)"),
  );
  return { ...result, output, dir };
}

describe("runDay", () => {
  test("prints one line per part and case, examples before the input", async () => {
    const { failed, output } = await runWith({
      "solution.ts": `
        export const cases = [
          { file: "input.txt" },
          { file: "example.txt", part1: 2, part2: 3 },
        ];
        ${SOLVER}`,
      "example.txt": "a\nb\n",
      "input.txt": "a\nb\nc\n",
    });

    expect(failed).toBe(false);
    expect(output).toEqual([
      "Day 1 · 2026 · days/01/solution.ts",
      "",
      "Part 1",
      "  ✔ example.txt  2  (time)",
      "  ? input.txt    3  (time)",
      "",
      "Part 2",
      "  ✔ example.txt  3  (time)",
      "  ? input.txt    5  (time)",
    ]);
  });

  test("hands the solution normalised text: LF only, no trailing newline", async () => {
    const { output } = await runWith({
      "solution.ts": `
        export const cases = [{ file: "example.txt" }];
        export function part1(input: string) { return JSON.stringify(input); }
        export function part2() { return undefined; }`,
      "example.txt": " a\r\nb \r\n\r\n",
    });
    expect(output).toContain('  ? example.txt  " a\\nb "  (time)');
  });

  test("a mismatch fails the run and skips input.txt for that part only", async () => {
    const { failed, output } = await runWith({
      "solution.ts": `
        export const cases = [
          { file: "example.txt", part1: 99, part2: 3 },
          { file: "input.txt" },
        ];
        ${SOLVER}`,
      "example.txt": "a\nb\n",
      "input.txt": "a\nb\nc\n",
    });

    expect(failed).toBe(true);
    expect(output).toEqual([
      "Day 1 · 2026 · days/01/solution.ts",
      "",
      "Part 1",
      "  ✖ example.txt  2  expected 99  (time)",
      "  ○ input.txt    fix the example first (-i to run anyway)",
      "",
      "Part 2",
      "  ✔ example.txt  3  (time)",
      "  ? input.txt    5  (time)",
    ]);
  });

  test("input mode runs input.txt even when an example would fail", async () => {
    const { failed, output } = await runWith(
      {
        "solution.ts": `
          export const cases = [
            { file: "example.txt", part1: 99 },
            { file: "input.txt", part1: 3 },
          ];
          ${SOLVER}`,
        "example.txt": "a\nb\n",
        "input.txt": "a\nb\nc\n",
      },
      { mode: "input", part: 1 },
    );

    expect(failed).toBe(false);
    expect(output.slice(2)).toEqual(["Part 1", "  ✔ input.txt    3  (time)"]);
  });

  test("examples mode and a single part", async () => {
    const { output } = await runWith(
      {
        "solution.ts": `
          export const cases = [
            { file: "example.txt", part1: 2 },
            { file: "example2.txt", part2: 1, only: 2 },
            { file: "input.txt" },
          ];
          ${SOLVER}`,
        "example.txt": "a\nb\n",
        "example2.txt": "z\n",
        "input.txt": "a\nb\nc\n",
      },
      { mode: "examples", part: 2 },
    );

    expect(output.slice(2)).toEqual([
      "Part 2",
      "  ? example.txt   3  (time)",
      "  ✔ example2.txt  1  (time)",
    ]);
  });

  test("undefined means not implemented, and is not a failure", async () => {
    const { failed, output } = await runWith({
      "solution.ts": `
        export const cases = [{ file: "example.txt", part1: 5 }, { file: "input.txt" }];
        export function part1() { return undefined; }`,
      "example.txt": "a\n",
      "input.txt": "b\n",
    });

    expect(failed).toBe(false);
    expect(output.slice(2)).toEqual([
      "Part 1",
      "  - example.txt  not implemented",
      "  - input.txt    not implemented",
      "",
      "Part 2",
      "  - example.txt  not implemented",
      "  - input.txt    not implemented",
    ]);
  });

  test("a throw is reported with a trimmed stack, and the other cases still run", async () => {
    const { failed, output } = await runWith({
      "solution.ts": `
        export const cases = [
          { file: "example.txt" },
          { file: "example2.txt", part1: 1 },
          { file: "input.txt" },
        ];
        function explode(input: string): number {
          if (input.startsWith("bad")) throw new RangeError("no good");
          return 1;
        }
        export function part1(input: string) {
          // "+ 0" keeps this from being a tail call, which would drop the frame.
          return explode(input) + 0;
        }
        export function part2(input: string) { return input.length; }`,
      "example.txt": "bad\n",
      "example2.txt": "fine\n",
      "input.txt": "fine\n",
    });

    expect(failed).toBe(true);
    expect(output.slice(2, 7)).toEqual([
      "Part 1",
      "  ! example.txt   RangeError: no good  (time)",
      expect.stringMatching(
        /^ {6}at explode \(days\/01\/solution\.ts:\d+:\d+\)$/,
      ),
      expect.stringMatching(
        /^ {6}at part1 \(days\/01\/solution\.ts:\d+:\d+\)$/,
      ),
      "  ✔ example2.txt  1  (time)",
    ]);
    // The example threw, so the real input is held back for part 1...
    expect(output[7]).toBe(
      "  ○ input.txt     fix the example first (-i to run anyway)",
    );
    // ...but part 2 is unaffected.
    expect(output.slice(9)).toEqual([
      "Part 2",
      "  ? example.txt   3  (time)",
      "  ? example2.txt  4  (time)",
      "  ? input.txt     4  (time)",
    ]);
    expect(output.join("\n")).not.toContain("cli/run.ts");
  });

  test("async parts are awaited, and bigint and string answers compare as strings", async () => {
    const { failed, output } = await runWith({
      "solution.ts": `
        export const cases = [{ file: "example.txt", part1: "9007199254740993", part2: 7 }];
        export async function part1() { return 9007199254740993n; }
        export async function part2() { await Bun.sleep(1); return "7"; }`,
      "example.txt": "x\n",
    });

    expect(failed).toBe(false);
    expect(output).toContain("  ✔ example.txt  9007199254740993  (time)");
    expect(output).toContain("  ✔ example.txt  7  (time)");
  });

  test("a number too big to be exact is flagged on its line", async () => {
    const { failed, output } = await runWith({
      "solution.ts": `
        export const cases = [{ file: "example.txt" }];
        export function part1() { return 2 ** 53 + 2; }
        export function part2() { return 2n ** 53n + 2n; }`,
      "example.txt": "x\n",
    });

    expect(failed).toBe(false);
    expect(output).toContain(
      "  ? example.txt  9007199254740994  (time)  past 2^53, precision is lost; use BigInt",
    );
    // The same value as a bigint is exact, so it gets no note.
    expect(output).toContain("  ? example.txt  9007199254740994  (time)");
  });

  test("returning something that is not an answer is flagged", async () => {
    const { failed, output } = await runWith({
      "solution.ts": `
        export const cases = [{ file: "example.txt" }];
        export function part1() { return [1, 2]; }
        export function part2() { return null; }`,
      "example.txt": "x\n",
    });

    expect(failed).toBe(true);
    expect(output.join("\n")).toContain("part1 returned an array");
    expect(output.join("\n")).toContain("part2 returned null");
  });

  test("an empty file is skipped with a hint that names the day", async () => {
    const { failed, output } = await runWith(
      {
        "solution.ts": `
          export const cases = [{ file: "example.txt", part1: 1 }, { file: "input.txt" }];
          ${SOLVER}`,
        "example.txt": "\n",
        "input.txt": "",
      },
      { day: 20 },
    );

    expect(failed).toBe(false);
    // Plain `bun aoc fetch` would fetch the default day, not this one.
    expect(output.slice(2, 5)).toEqual([
      "Part 1",
      "  ○ example.txt  empty: paste the example from the puzzle text into it",
      "  ○ input.txt    empty: run `bun aoc fetch 20` or paste your puzzle input into it",
    ]);
  });

  test("a file holding only whitespace counts as empty", async () => {
    const { failed, output } = await runWith({
      "solution.ts": `
        export const cases = [{ file: "example.txt", part1: 1 }, { file: "input.txt" }];
        export function part1() { throw new Error("must not run on an empty file"); }
        export function part2() { return undefined; }`,
      "example.txt": "  \n\t\n \r\n",
      "input.txt": " ",
    });

    expect(failed).toBe(false);
    expect(output.slice(2, 5)).toEqual([
      "Part 1",
      "  ○ example.txt  empty: paste the example from the puzzle text into it",
      "  ○ input.txt    empty: run `bun aoc fetch 1` or paste your puzzle input into it",
    ]);
  });

  test("a case file that does not exist is created empty, and the line says so", async () => {
    const { failed, output, dir } = await runWith({
      "solution.ts": `
        export const cases = [
          { file: "example.txt", part1: 2 },
          { file: "exmaple2.txt", part1: 1 },
          { file: "input.txt" },
        ];
        ${SOLVER}`,
      "example.txt": "a\nb\n",
    });

    expect(failed).toBe(false);
    // Both parts say it, although only the first one did the creating.
    for (const part of ["Part 1", "Part 2"]) {
      const at = output.indexOf(part);
      expect(output.slice(at + 2, at + 4)).toEqual([
        "  ○ exmaple2.txt  did not exist, created it empty: paste into it or fix the name in `cases`",
        "  ○ input.txt     did not exist, created it empty: run `bun aoc fetch 1` or paste your puzzle input into it",
      ]);
    }
    // Created so that watch mode can notice when it gets filled in.
    expect(readFileSync(join(dir, "exmaple2.txt"), "utf8")).toBe("");
    expect(existsSync(join(dir, "input.txt"))).toBe(true);
  });

  test("a missing solution is a clear failure", async () => {
    const { failed, output } = await runWith({});
    expect(failed).toBe(true);
    expect(output.join("\n")).toContain(
      "days/01/solution.ts does not exist. Create it with: bun aoc new 1",
    );
  });

  test("a syntax error is shown with its source line instead of crashing", async () => {
    const { failed, output } = await runWith({
      "solution.ts": "export function part1( { return 1; }\n",
    });
    expect(failed).toBe(true);
    const text = output.join("\n");
    expect(text).toContain("Could not load the solution:");
    expect(text).toContain("export function part1( {");
    expect(text).toContain("days/01/solution.ts:1");
  });

  test("a missing or malformed cases export is explained", async () => {
    const missing = await runWith({ "solution.ts": SOLVER });
    expect(missing.failed).toBe(true);
    expect(missing.output.join("\n")).toContain("must export a `cases` array");

    const malformed = await runWith({
      "solution.ts": `export const cases = [{ file: "example.txt", only: 3 }];`,
    });
    expect(malformed.failed).toBe(true);
    expect(malformed.output.join("\n")).toContain("cases[0].only");
  });
});
