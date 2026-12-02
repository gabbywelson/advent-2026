/** Running a day's solution against its cases and printing the results. */

import { existsSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { Answer, Case } from "@lib/aoc.ts";
import type { RunMode } from "./args.ts";
import {
  casesFor,
  expectedFor,
  INPUT_FILE,
  isInputCase,
  judge,
  normaliseInput,
  type Part,
  validateCases,
} from "./cases.ts";
import { dayDir } from "./days.ts";
import {
  formatResult,
  type Outcome,
  type Paint,
  relativisePaths,
} from "./format.ts";

export type RunOptions = {
  root: string;
  year: number;
  day: number;
  /** Run one part only. Both when left out. */
  part?: Part;
  mode: RunMode;
  paint: Paint;
  /** Where output goes. One call per line (or block of lines). */
  write: (text: string) => void;
};

/**
 * Read one of a day's text files.
 *
 * The file is loaded with a text import rather than readFileSync because
 * `bun --watch` only watches files that were imported. For the same reason a
 * missing file is created empty first: a file that does not exist at startup
 * would never be watched, so pasting into it later would not trigger a re-run.
 * `created` collects the paths made that way, so the result line can say so.
 */
async function loadText(path: string, created: Set<string>): Promise<string> {
  if (!existsSync(path)) {
    writeFileSync(path, "");
    created.add(path);
  }
  const module: { default: string } = await import(path, {
    with: { type: "text" },
  });
  return normaliseInput(module.default);
}

function isAnswer(value: unknown): value is Answer {
  return (
    value === undefined ||
    typeof value === "number" ||
    typeof value === "bigint" ||
    typeof value === "string"
  );
}

/** Why a case with nothing in its file was skipped, and what to do about it. */
function emptyFileReason(
  testCase: Case,
  day: number,
  wasCreated: boolean,
): string {
  const start = wasCreated ? "did not exist, created it empty" : "empty";
  if (isInputCase(testCase)) {
    return `${start}: run \`bun aoc fetch ${day}\` or paste your puzzle input into it`;
  }
  return wasCreated
    ? `${start}: paste into it or fix the name in \`cases\``
    : `${start}: paste the example from the puzzle text into it`;
}

/** Run one part against one file and say what happened. Never throws. */
async function runCase(
  solve: unknown,
  part: Part,
  testCase: Case,
  day: { dir: string; number: number; createdFiles: Set<string> },
): Promise<Outcome> {
  const path = join(day.dir, testCase.file);
  let input: string;
  try {
    input = await loadText(path, day.createdFiles);
  } catch (error) {
    return { kind: "threw", error, ms: 0 };
  }

  // Only spaces and newlines is as good as empty: there is nothing to solve.
  if (input.trim() === "") {
    const wasCreated = day.createdFiles.has(path);
    return {
      kind: "skipped",
      reason: emptyFileReason(testCase, day.number, wasCreated),
    };
  }

  if (typeof solve !== "function") return { kind: "todo" };

  const start = performance.now();
  let answer: unknown;
  try {
    answer = await solve(input);
  } catch (error) {
    return { kind: "threw", error, ms: performance.now() - start };
  }
  const ms = performance.now() - start;

  if (!isAnswer(answer)) {
    const got = Array.isArray(answer) ? "an array" : `${typeof answer}`;
    const error = new TypeError(
      `part${part} returned ${answer === null ? "null" : got}; return a number, bigint or string`,
    );
    error.stack = undefined;
    return { kind: "threw", error, ms };
  }

  const expected = expectedFor(testCase, part);
  const verdict = judge(answer, expected);
  switch (verdict) {
    case "todo":
      return { kind: "todo" };
    case "unchecked":
      return { kind: "unchecked", answer, ms };
    case "pass":
      return { kind: "pass", answer, ms };
    case "fail":
      return { kind: "fail", answer, expected, ms };
  }
}

/**
 * Run a day and print one line per (part, case).
 *
 * Returns `failed: true` if anything mismatched, threw, or could not be
 * loaded. The caller turns that into an exit code; nothing here calls
 * process.exit, which would kill watch mode.
 */
export async function runDay(
  options: RunOptions,
): Promise<{ failed: boolean }> {
  const { root, year, day, mode, paint, write } = options;
  const dir = dayDir(root, day);
  const solutionPath = join(dir, "solution.ts");
  const shownPath = relative(root, solutionPath);

  write(`${paint.bold(`Day ${day}`)} ${paint.dim(`· ${year} · ${shownPath}`)}`);

  if (!existsSync(solutionPath)) {
    write(
      paint.red(
        `\n${shownPath} does not exist. Create it with: bun aoc new ${day}`,
      ),
    );
    return { failed: true };
  }

  let solution: Record<string, unknown>;
  try {
    solution = await import(solutionPath);
  } catch (error) {
    // Syntax errors and top-level throws land here. Bun.inspect renders them
    // with the offending source line, which is exactly what is needed.
    write(paint.red("\nCould not load the solution:"));
    write(
      relativisePaths(Bun.inspect(error, { colors: false }), root).trimEnd(),
    );
    return { failed: true };
  }

  const checked = validateCases(solution.cases);
  if (!checked.ok) {
    write(paint.red(`\n${checked.message}`));
    return { failed: true };
  }

  const parts: Part[] = options.part === undefined ? [1, 2] : [options.part];
  const fileWidth = Math.max(
    INPUT_FILE.length,
    ...checked.cases.map((testCase) => testCase.file.length),
  );
  // Files this run had to create, so both parts report them the same way.
  const createdFiles = new Set<string>();
  let failed = false;

  for (const part of parts) {
    write(`\n${paint.cyan(`Part ${part}`)}`);
    const cases = casesFor(checked.cases, part, mode);
    if (cases.length === 0) {
      write(paint.dim("  (no cases to run)"));
      continue;
    }

    let exampleFailed = false;
    for (const testCase of cases) {
      const skipInput = isInputCase(testCase) && exampleFailed;
      const outcome: Outcome = skipInput
        ? {
            kind: "skipped",
            reason: "fix the example first (-i to run anyway)",
          }
        : await runCase(solution[`part${part}`], part, testCase, {
            dir,
            number: day,
            createdFiles,
          });

      write(formatResult(testCase.file, outcome, { paint, root, fileWidth }));

      const bad = outcome.kind === "fail" || outcome.kind === "threw";
      if (bad) failed = true;
      if (bad && !isInputCase(testCase)) exampleFailed = true;
    }
  }

  return { failed };
}
