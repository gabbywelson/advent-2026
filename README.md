<img src="assets/icon.svg" width="64" height="64" alt="">

# advent-2026

A workspace for [Advent of Code 2026](https://adventofcode.com/2026) in TypeScript on Bun.

The goal is practice: data structures and algorithms, worked out and typed by hand. The repo provides a runner, input parsing helpers and a coaching setup for AI agents. It contains no solutions other than the ones written here day by day.

## Setup

Requires [Bun](https://bun.sh) 1.3 or newer.

```sh
bun install
cp .env.example .env   # optional
```

`.env` holds `AOC_SESSION`, your adventofcode.com session cookie. With it, `bun aoc fetch` downloads your puzzle input and the full puzzle text. To find it: log in at adventofcode.com, open the browser dev tools, go to Application (or Storage) > Cookies, and copy the value of `session`. Treat it like a password; `.env` is git-ignored.

The cookie is optional. Without it you paste your input into `days/NN/input.txt` by hand, and `fetch` still saves the public puzzle text (part 1 only).

## Daily loop

1. `bun aoc new` creates `days/NN/` with `solution.ts`, `example.txt` and `input.txt`. With `AOC_SESSION` set it also downloads the input and `puzzle.md`. It never overwrites your solution, example or input.
2. Read the puzzle in `days/NN/puzzle.md` or on the site. Paste the example into `example.txt` and put its expected answer in `cases` at the top of `solution.ts`.
3. `bun aoc -w` runs the day and runs it again on every save. Write `part1` until the example passes.
4. Submit the answer for `input.txt` on the website. Once it is accepted, record it in `cases` so later refactors are checked against it.
5. `bun aoc fetch` again to add part 2's text to `puzzle.md` (this needs the cookie), then repeat steps 2 to 4 for `part2`.
6. Optional: `/debrief` in Claude Code for a review of the finished day and a `JOURNAL.md` entry.

Without a day number, `new` uses today's puzzle during December (US Eastern time) and otherwise the day after the newest folder; the other commands use today's folder if it exists, otherwise the newest one. Run `bun aoc` from the repo root, which is where `.env` is read. Any command takes a day: `bun aoc 7`, `bun aoc new 7`, `bun aoc fetch 7`.

| Run option     | Effect                                                         |
| -------------- | -------------------------------------------------------------- |
| `-p 1`, `-p 2` | Run only that part                                             |
| `-e`           | Examples only                                                  |
| `-i`           | `input.txt` only, even while an example is failing             |
| `-w`           | Re-run when the solution, `lib/` or the day's txt files change |

Examples run first. If one fails, `input.txt` is skipped for that part until it passes. `bun aoc help` lists everything, including what the result marks mean.

## The solution file

A day is one file, `days/NN/solution.ts`, with three exports:

- `cases`: the files to run against, each with the answers you expect from it.
- `part1(input)` and `part2(input)`: each receives a file's text and returns a `number`, `bigint` or `string`. Returning `undefined` means "not implemented yet".

For a made-up puzzle where each line is a list of numbers, part 1 asks for the sum of all of them and part 2 for the largest sum of a single line:

```ts
import type { Answer, Case } from "@lib/aoc.ts";
import { intRows } from "@lib/input.ts";

export const cases: Case[] = [
  { file: "example.txt", part1: 21, part2: 15 },
  { file: "input.txt" }, // add part1 / part2 here once the site accepts them
];

function sum(numbers: number[]): number {
  let total = 0;
  for (const n of numbers) total += n;
  return total;
}

export function part1(input: string): Answer {
  return sum(intRows(input).map(sum));
}

export function part2(input: string): Answer {
  return Math.max(...intRows(input).map(sum));
}
```

A case with no expected answer still runs and prints what it got, marked `?`. If part 2 has its own example, add a file and limit it to that part: `{ file: "example2.txt", part2: 7, only: 2 }`. Case files must be `.txt` files in the day's folder, because those are what git ignores.

Anything the solution prints with `console.log` passes straight through, just above the result line of the run that printed it.

## Input helpers

`lib/input.ts` turns puzzle text into plain values. Import from `@lib/input.ts`.

| Helper                            | Returns      | What it does                                                                                |
| --------------------------------- | ------------ | ------------------------------------------------------------------------------------------- |
| `lines(input)`                    | `string[]`   | One per line. Blank lines in the middle are kept; lines are not trimmed.                    |
| `blocks(input)`                   | `string[]`   | Sections separated by blank lines, each a multi-line string.                                |
| `ints(input)`                     | `number[]`   | Every integer in order. `-` is a sign unless it follows a digit, so `"3-5"` gives `[3, 5]`. |
| `digits(input)`                   | `number[]`   | Every digit character as its own number.                                                    |
| `words(input)`                    | `string[]`   | Split on whitespace, empties dropped.                                                       |
| `chars(input)`                    | `string[]`   | One element per character.                                                                  |
| `splitOn(input, separator = ",")` | `string[]`   | Split on a string or RegExp and trim each piece. Empty fields are kept.                     |
| `intRows(input)`                  | `number[][]` | The integers of each non-blank line.                                                        |
| `grid(input)`                     | `string[][]` | Characters by `[row][col]`.                                                                 |
| `gridOf(input, map)`              | `T[][]`      | `grid` with each cell passed through `map(char, row, col)`.                                 |
| `digitGrid(input)`                | `number[][]` | A grid of single digits; a non-digit becomes `NaN`.                                         |

All of them handle Windows line endings and the trailing newline. `lib/` is parsing only on purpose: queues, searches, grid neighbours and the like get written by hand in a solution, and your own helper can be promoted into `lib/` once you have written it. See `lib/README.md`.

## Coaching

`AGENTS.md` tells any AI agent working here to coach instead of solve: TypeScript, Bun and tooling questions get full answers, and puzzle help comes as hints on a four-rung ladder (nudge, direction, name, plan) that only climbs when you ask. `CLAUDE.md` imports it for Claude Code and adds two skills, `/hint [day]` for one hint at the next rung and `/debrief [day]` for a review once both parts are solved. `.claude/settings.json` makes Claude ask for confirmation before it edits anything under `days/`, and stops it reading `.env`; if the edit prompt appears and you did not ask for the edit, decline it.

Things you can say, in plain words:

- "hint" for the next rung, or "name it", "the plan", "rung 3" for a specific one. With the skill, a bare number is a day: `/hint 3` is day 3, `/hint rung 3` is rung 3.
- "check my idea" for a straight verdict on an approach without a replacement.
- "reveal" for the full solution. You will be asked once to confirm, and it is noted in the journal.

`JOURNAL.md` records concepts met and help used per day, so later sessions start from what you already know. Agents also keep a one-line tally there of the hints given on an unfinished day.

## Puzzle text and inputs stay local

Advent of Code asks that puzzle text and personal inputs are not redistributed. `.gitignore` covers `puzzle.md` and every `.txt` file under `days/`. Keep their contents out of committed files, including comments and the journal.

## Other scripts

| Command             | What it does                                                                |
| ------------------- | --------------------------------------------------------------------------- |
| `bun test`          | Tests for `cli/` and `lib/`                                                 |
| `bun run typecheck` | `tsc --noEmit` over `cli/`, `lib/` and `days/`                              |
| `bun run check`     | Biome lint and format check                                                 |
| `bun run fix`       | The same, applying safe fixes and formatting (this includes your solutions) |
