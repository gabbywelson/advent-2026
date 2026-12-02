/**
 * Downloading a day's personal input (input.txt) and puzzle text (puzzle.md).
 *
 * Advent of Code is run by one person and asks scripts to be gentle, so this
 * module: never asks before a puzzle unlocks, never downloads an input twice,
 * refreshes puzzle.md at most once a minute, and identifies itself with a
 * User-Agent. At most two requests are made per call.
 */

import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import {
  dayDir,
  formatWait,
  isUnlocked,
  puzzleUrl,
  unlockTime,
} from "./days.ts";
import type { Paint } from "./format.ts";
import { puzzleToMarkdown } from "./html.ts";

/** Used when AOC_USER_AGENT is not set. Deliberately says nothing about who you are. */
export const DEFAULT_USER_AGENT =
  "aoc-runner/1.0 (personal Advent of Code helper script)";

/** How long a puzzle.md stays fresh before `fetch` will ask the site again. */
export const PUZZLE_REFRESH_MS = 60_000;

/** The slice of `fetch` this module needs; tests pass a fake. */
export type HttpGet = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<{ status: number; text(): Promise<string> }>;

/** Give up on a request after this long rather than hang. */
const TIMEOUT_MS = 20_000;

export type FetchOptions = {
  root: string;
  year: number;
  day: number;
  /** Ignore the once-a-minute limit on puzzle.md. */
  force: boolean;
  /** The adventofcode.com session cookie, if the user has set one. */
  session: string | undefined;
  userAgent: string;
  now: Date;
  http: HttpGet;
  paint: Paint;
  write: (text: string) => void;
};

/**
 * - "done": everything that could be fetched is in place
 * - "locked": the puzzle has not unlocked yet, so nothing was requested
 * - "incomplete": something is still missing (no session, or a request failed)
 */
export type FetchStatus = "done" | "locked" | "incomplete";

/**
 * Decide whether a response is an error, and explain it. Returns undefined
 * when the response looks like real content.
 *
 * Advent of Code answers some problems with a 200-looking page of prose, so
 * the body is checked as well as the status.
 */
export function describeProblem(
  status: number,
  body: string,
): string | undefined {
  if (body.includes("Please don't repeatedly request this endpoint")) {
    return "the site says this puzzle is not unlocked yet";
  }
  if (
    status === 400 ||
    body.includes("Please log in") ||
    body.includes("Puzzle inputs differ by user")
  ) {
    return "the site did not accept your session cookie (it is missing or has expired): update AOC_SESSION in .env";
  }
  if (status === 404) {
    return "not found (404): that puzzle does not exist, or is not out yet";
  }
  if (status === 500) {
    return "the site returned a server error (500). A mistyped AOC_SESSION can cause this too";
  }
  if (status < 200 || status >= 300) {
    return `unexpected response from the site (HTTP ${status})`;
  }
  return undefined;
}

function headers(options: FetchOptions): Record<string, string> {
  const result: Record<string, string> = { "User-Agent": options.userAgent };
  if (options.session !== undefined) {
    result.Cookie = `session=${options.session}`;
  }
  return result;
}

/** GET a page. Returns its text, or a description of what went wrong. */
async function get(
  url: string,
  options: FetchOptions,
): Promise<{ ok: true; body: string } | { ok: false; problem: string }> {
  try {
    const response = await options.http(url, {
      headers: headers(options),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.text();
    const problem = describeProblem(response.status, body);
    return problem === undefined ? { ok: true, body } : { ok: false, problem };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, problem: `could not reach the site (${reason})` };
  }
}

function isNonEmptyFile(path: string): boolean {
  return existsSync(path) && readFileSync(path, "utf8").trim() !== "";
}

/** Download input.txt unless it is already there. Returns true when it is in place. */
async function fetchInput(
  dir: string,
  options: FetchOptions,
): Promise<boolean> {
  const { paint, write, year, day, root } = options;
  const path = join(dir, "input.txt");
  const shown = relative(root, path);
  const url = `${puzzleUrl(year, day)}/input`;

  if (isNonEmptyFile(path)) {
    write(
      paint.dim(
        `  = ${shown} already here (inputs never change, so it is not downloaded again)`,
      ),
    );
    return true;
  }

  if (options.session === undefined) {
    write(
      `  ${paint.yellow("?")} ${shown} not downloaded: AOC_SESSION is not set`,
    );
    write(
      [
        `      Either open ${url} in your browser and paste its contents into ${shown},`,
        "      or copy .env.example to .env and set AOC_SESSION (the file explains where to find it).",
      ].join("\n"),
    );
    return false;
  }

  const result = await get(url, options);
  if (!result.ok) {
    write(`  ${paint.red("!")} ${shown} not downloaded: ${result.problem}`);
    return false;
  }
  if (result.body.trim() === "") {
    write(
      `  ${paint.red("!")} ${shown} not downloaded: the site sent an empty input`,
    );
    return false;
  }

  writeFileSync(path, result.body);
  const lineCount = result.body.replace(/\n+$/, "").split("\n").length;
  write(
    `  ${paint.green("+")} ${shown} downloaded (${lineCount} ${lineCount === 1 ? "line" : "lines"})`,
  );
  return true;
}

/** Download the puzzle page and save it as puzzle.md. Returns true when it is in place. */
async function fetchPuzzle(
  dir: string,
  options: FetchOptions,
): Promise<boolean> {
  const { paint, write, year, day, root, now } = options;
  const path = join(dir, "puzzle.md");
  const shown = relative(root, path);
  const url = puzzleUrl(year, day);

  if (existsSync(path) && !options.force) {
    const age = now.getTime() - statSync(path).mtimeMs;
    if (age >= 0 && age < PUZZLE_REFRESH_MS) {
      write(
        paint.dim(
          `  = ${shown} was fetched less than a minute ago (--force to fetch it again)`,
        ),
      );
      return true;
    }
  }

  const result = await get(url, options);
  if (!result.ok) {
    write(`  ${paint.red("!")} ${shown} not downloaded: ${result.problem}`);
    return false;
  }

  const puzzle = puzzleToMarkdown(result.body, url);
  if (puzzle === undefined) {
    write(
      `  ${paint.red("!")} ${shown} not written: no puzzle text found on ${url}`,
    );
    return false;
  }

  writeFileSync(path, puzzle.markdown);
  const which =
    puzzle.parts >= 2
      ? "parts 1 and 2"
      : "part 1; run fetch again once part 1 is solved to add part 2";
  write(`  ${paint.green("+")} ${shown} written (${which})`);
  return true;
}

/**
 * Fetch whatever is missing for a day. The day folder must already exist.
 * Prints what it did and never throws for network or HTTP problems.
 */
export async function fetchDay(options: FetchOptions): Promise<FetchStatus> {
  const { root, year, day, now, paint, write } = options;
  const dir = dayDir(root, day);

  if (!isUnlocked(year, day, now)) {
    const unlock = unlockTime(year, day);
    const wait = formatWait(unlock.getTime() - now.getTime());
    const when = unlock.toLocaleString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    write(
      paint.yellow(
        `Day ${day} unlocks in ${wait} (${when}, your time). Nothing was requested from adventofcode.com.`,
      ),
    );
    return "locked";
  }

  // One after the other, not in parallel: be a light touch on the server.
  const haveInput = await fetchInput(dir, options);
  const havePuzzle = await fetchPuzzle(dir, options);
  return haveInput && havePuzzle ? "done" : "incomplete";
}
