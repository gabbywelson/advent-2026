/** Creating a new day folder from cli/template. Never overwrites anything. */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dayDir, pad, puzzleUrl } from "./days.ts";
import type { FetchStatus } from "./fetch.ts";

/** Fill in the template's placeholders: __YEAR__ and __DAY__. */
export function fillTemplate(
  template: string,
  year: number,
  day: number,
): string {
  return template
    .replaceAll("__YEAR__", String(year))
    .replaceAll("__DAY__", String(day));
}

/** Write a file only if it is not there yet. Returns true if it was created. */
function writeIfMissing(path: string, content: string): boolean {
  try {
    // "wx" fails instead of overwriting when the file already exists.
    writeFileSync(path, content, { flag: "wx" });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

export type ScaffoldResult = {
  /** Absolute path of the day folder. */
  dir: string;
  /** File names that were created. */
  created: string[];
  /** File names that already existed and were left alone. */
  kept: string[];
};

/**
 * Create days/NN with solution.ts (from the template) and empty example.txt
 * and input.txt. Existing files are left exactly as they are.
 */
export function scaffoldDay(options: {
  root: string;
  templateDir: string;
  year: number;
  day: number;
}): ScaffoldResult {
  const { root, templateDir, year, day } = options;
  const dir = dayDir(root, day);
  mkdirSync(dir, { recursive: true });

  const template = readFileSync(join(templateDir, "solution.ts"), "utf8");
  const files: [name: string, content: string][] = [
    ["solution.ts", fillTemplate(template, year, day)],
    ["example.txt", ""],
    ["input.txt", ""],
  ];

  const result: ScaffoldResult = { dir, created: [], kept: [] };
  for (const [name, content] of files) {
    const created = writeIfMissing(join(dir, name), content);
    (created ? result.created : result.kept).push(name);
  }
  return result;
}

/**
 * The "Next steps" list `bun aoc new` prints after creating a day.
 *
 * `fetched` says how the download went, which decides whether input.txt still
 * needs attention. `hasPuzzle` is whether days/NN/puzzle.md exists, however it
 * got there.
 */
export function nextSteps(options: {
  year: number;
  day: number;
  fetched: FetchStatus;
  hasPuzzle: boolean;
}): string[] {
  const { year, day, fetched, hasPuzzle } = options;
  const folder = `days/${pad(day)}`;
  const url = puzzleUrl(year, day);

  const inputStep: Record<FetchStatus, string | undefined> = {
    done: undefined,
    locked: `When it unlocks, download your input and the puzzle text: bun aoc fetch ${day}`,
    failed: `Something could not be downloaded (see above). Try again with \`bun aoc fetch ${day}\`, or paste your input into ${folder}/input.txt`,
    "no-session": `Paste your input from ${url}/input into ${folder}/input.txt`,
  };

  return [
    hasPuzzle
      ? `Read the puzzle: ${folder}/puzzle.md (or ${url})`
      : `Read the puzzle: ${url}`,
    `Paste the example from the puzzle text into ${folder}/example.txt`,
    `Put the example's expected answer in \`cases\` at the top of ${folder}/solution.ts`,
    ...(inputStep[fetched] === undefined ? [] : [inputStep[fetched]]),
    `Start solving: bun aoc ${day} -w`,
  ];
}
