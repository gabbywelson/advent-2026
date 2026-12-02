/** Deciding which cases to run and judging what came back. Pure: no I/O. */

import type { Answer, Case } from "@lib/aoc.ts";
import { normaliseNewlines } from "@lib/input.ts";
import type { RunMode } from "./args.ts";

export type Part = 1 | 2;

/** The personal puzzle input. Every other file counts as an example. */
export const INPUT_FILE = "input.txt";

export function isInputCase(testCase: Case): boolean {
  return testCase.file === INPUT_FILE;
}

/**
 * Prepare a file's text for a solution: CRLF becomes LF and trailing newlines
 * are removed (the same `normaliseNewlines` the lib/input.ts helpers use).
 * Other whitespace stays, because grids can depend on it.
 */
export function normaliseInput(text: string): string {
  // Some editors put an invisible byte-order mark at the very start of a file.
  const withoutBom = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  return normaliseNewlines(withoutBom);
}

/**
 * Check the `cases` export of a solution. Returns the cases, or a message
 * explaining what is wrong with them.
 */
export function validateCases(
  value: unknown,
): { ok: true; cases: Case[] } | { ok: false; message: string } {
  const shape = `export const cases: Case[] = [{ file: "example.txt", part1: 42 }, { file: "input.txt" }];`;
  if (!Array.isArray(value)) {
    return {
      ok: false,
      message: `solution.ts must export a \`cases\` array, for example:\n  ${shape}`,
    };
  }
  for (const [index, entry] of value.entries()) {
    const where = `cases[${index}]`;
    if (typeof entry !== "object" || entry === null) {
      return {
        ok: false,
        message: `${where} must be an object like { file: "example.txt" }`,
      };
    }
    const { file, only } = entry as Record<string, unknown>;
    if (typeof file !== "string" || file === "") {
      return {
        ok: false,
        message: `${where}.file must be a file name such as "example.txt"`,
      };
    }
    // A plain name ending in .txt: no folders, no "../", no other extension.
    if (!/^[^/\\]+\.txt$/.test(file)) {
      return {
        ok: false,
        message: [
          `${where}.file must be a .txt file name inside the day folder, such as "example.txt" (got ${JSON.stringify(file)}).`,
          "Only .txt files under days/ are git-ignored, which keeps puzzle text out of the repository.",
        ].join("\n"),
      };
    }
    if (only !== undefined && only !== 1 && only !== 2) {
      return {
        ok: false,
        message: `${where}.only must be 1 or 2 when present`,
      };
    }
  }
  return { ok: true, cases: value as Case[] };
}

/**
 * The cases to run for one part, in running order: examples first, then
 * input.txt, so an example can veto the real input.
 *
 * @example
 * casesFor(cases, 2, "examples") // every example that is not `only: 1`
 */
export function casesFor(cases: Case[], part: Part, mode: RunMode): Case[] {
  const wanted = cases.filter((testCase) => {
    if (testCase.only !== undefined && testCase.only !== part) return false;
    if (mode === "examples") return !isInputCase(testCase);
    if (mode === "input") return isInputCase(testCase);
    return true;
  });
  return [
    ...wanted.filter((testCase) => !isInputCase(testCase)),
    ...wanted.filter(isInputCase),
  ];
}

/** The expected answer a case records for a part, if any. */
export function expectedFor(testCase: Case, part: Part): Answer {
  return part === 1 ? testCase.part1 : testCase.part2;
}

export type Verdict = "pass" | "fail" | "unchecked" | "todo";

/**
 * Compare what a part returned with what the case expects.
 *
 * - "todo":      the part returned undefined (not implemented yet)
 * - "unchecked": it returned an answer, but no expected value is recorded
 * - "pass" / "fail": compared as strings, so 42 matches "42" and 42n
 */
export function judge(actual: Answer, expected: Answer): Verdict {
  if (actual === undefined) return "todo";
  if (expected === undefined) return "unchecked";
  return String(actual) === String(expected) ? "pass" : "fail";
}
