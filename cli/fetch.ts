/**
 * Downloading a day's personal input (input.txt) and puzzle text (puzzle.md).
 *
 * Advent of Code is run by one person and asks scripts to be gentle, so this
 * module: never asks before a puzzle unlocks, never downloads an input twice,
 * refreshes puzzle.md at most once a minute, and identifies itself with a
 * User-Agent. At most two requests are made per call, and only one if the
 * site cannot be reached at all.
 *
 * The session cookie is a password. It is only ever put in the Cookie header:
 * it is checked before a request is built, and blanked out of every message
 * this module prints.
 */

import {
  existsSync,
  readFileSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { normaliseNewlines } from "@lib/input.ts";
import {
  dayDir,
  formatWait,
  isUnlocked,
  puzzleUrl,
  unlockTime,
} from "./days.ts";
import type { Paint } from "./format.ts";
import { type PuzzleMarkdown, puzzleToMarkdown } from "./html.ts";

/** Used when AOC_USER_AGENT is not set. Deliberately says nothing about who you are. */
export const DEFAULT_USER_AGENT =
  "aoc-runner/1.0 (personal Advent of Code helper script)";

/** How long a puzzle.md stays fresh before `fetch` will ask the site again. */
export const PUZZLE_REFRESH_MS = 60_000;

/** Give up on a request after this long rather than hang. */
export const TIMEOUT_MS = 20_000;

/** The slice of `fetch` this module needs; tests pass a fake. */
export type HttpGet = (
  url: string,
  init: {
    headers: Record<string, string>;
    signal: AbortSignal;
    /** Never follow a redirect: the cookie must not travel to another address. */
    redirect: "manual";
  },
) => Promise<{ status: number; text(): Promise<string> }>;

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
  /** How long to wait for a response. Left out everywhere but in tests. */
  timeoutMs?: number;
};

/**
 * - "done": everything is in place
 * - "no-session": the puzzle text is in place and input.txt is waiting to be
 *   pasted, because AOC_SESSION is not set. The normal path without a cookie,
 *   not a failure
 * - "locked": the puzzle has not unlocked yet, so nothing was requested
 * - "failed": a request failed, the session was rejected or unusable, or a
 *   page could not be saved
 */
export type FetchStatus = "done" | "no-session" | "locked" | "failed";

/**
 * AOC_SESSION as it was typed into .env -> the bare cookie value. Forgives
 * spaces around it and a pasted "session=" in front. Blank means not set.
 *
 * @example
 * cleanSession(" session=abc123 ")   // "abc123"
 * cleanSession("  ")                 // undefined
 */
export function cleanSession(raw: string | undefined): string | undefined {
  const value = raw
    ?.trim()
    .replace(/^session=/, "")
    .trim();
  return value === undefined || value === "" ? undefined : value;
}

/**
 * Whether a session value can go in a Cookie header: printable ASCII with no
 * spaces. Anything else (a line break, a stray accent) makes the request fail
 * with an error that quotes the whole header, token included.
 */
export function isSendableSession(session: string): boolean {
  return /^[\x21-\x7e]+$/.test(session);
}

/**
 * Blank out the session cookie wherever it appears in a message. A real cookie
 * is a long hex string; a placeholder of a few characters is left alone, since
 * replacing it would only garble ordinary words in the output.
 */
function redact(text: string, session: string | undefined): string {
  if (session === undefined || session.length < 8) return text;
  return text.replaceAll(session, "[AOC_SESSION hidden]");
}

/**
 * Decide whether a response is an error, and explain it. Returns undefined
 * when the response looks like real content.
 *
 * Advent of Code answers some problems with a page of prose, so the body is
 * checked as well as the status. A puzzle page that arrived normally is the
 * exception: its text is a story, which is free to contain the same phrases.
 */
export function describeProblem(
  status: number,
  body: string,
  request: "input" | "puzzle",
): string | undefined {
  const arrived = status >= 200 && status < 300;
  const bodyIsMessage = request === "input" || !arrived;

  if (
    bodyIsMessage &&
    body.includes("Please don't repeatedly request this endpoint")
  ) {
    return "the site says this puzzle is not unlocked yet";
  }
  if (
    status === 400 ||
    (bodyIsMessage &&
      (body.includes("Please log in") ||
        body.includes("Puzzle inputs differ by user")))
  ) {
    return "the site did not accept your session cookie (it is missing or has expired): update AOC_SESSION in .env";
  }
  if (status === 404) {
    return "not found (404): that puzzle does not exist, or is not out yet";
  }
  if (status === 500) {
    return "the site returned a server error (500). A mistyped AOC_SESSION can cause this too";
  }
  if (!arrived) {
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

type Reply =
  | { ok: true; body: string }
  /** `unreachable`: no response at all (no connection, or it timed out). */
  | { ok: false; problem: string; unreachable: boolean };

/** GET a page. Returns its text, or a description of what went wrong. */
async function get(
  url: string,
  request: "input" | "puzzle",
  options: FetchOptions,
): Promise<Reply> {
  try {
    const response = await options.http(url, {
      headers: headers(options),
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
      redirect: "manual",
    });
    const body = await response.text();
    const problem = describeProblem(response.status, body, request);
    return problem === undefined
      ? { ok: true, body }
      : { ok: false, problem, unreachable: false };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      problem: `could not reach the site (${reason})`,
      unreachable: true,
    };
  }
}

function isNonEmptyFile(path: string): boolean {
  return existsSync(path) && readFileSync(path, "utf8").trim() !== "";
}

/**
 * Download input.txt unless it is already there.
 *
 * - "present": the file was already here, so nothing was asked of the site
 * - "downloaded": the site accepted the session and sent the input
 * - "no-session": it needs pasting by hand, because AOC_SESSION is not set
 * - "failed": the site answered, but not with an input
 * - "unreachable": the site did not answer at all
 */
async function fetchInput(
  dir: string,
  options: FetchOptions,
): Promise<"present" | "downloaded" | "no-session" | "failed" | "unreachable"> {
  const { paint, write, year, day, root } = options;
  const path = join(dir, "input.txt");
  const shown = relative(root, path);
  const url = `${puzzleUrl(year, day)}/input`;
  const failed = (why: string) =>
    write(`  ${paint.red("!")} ${shown} not downloaded: ${why}`);

  if (isNonEmptyFile(path)) {
    write(
      paint.dim(
        `  = ${shown} already here (inputs never change, so it is not downloaded again)`,
      ),
    );
    return "present";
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
    return "no-session";
  }

  const result = await get(url, "input", options);
  if (!result.ok) {
    failed(result.problem);
    return result.unreachable ? "unreachable" : "failed";
  }
  if (result.body.trim() === "") {
    failed("the site sent an empty input");
    return "failed";
  }
  // Real inputs are plain text. Markup means some other page came back.
  if (result.body.trimStart().startsWith("<")) {
    failed(
      "the site sent a web page instead of your input. Check that AOC_SESSION in .env is current",
    );
    return "failed";
  }

  writeFileSync(path, result.body);
  const lineCount = normaliseNewlines(result.body).split("\n").length;
  write(
    `  ${paint.green("+")} ${shown} downloaded (${lineCount} ${lineCount === 1 ? "line" : "lines"})`,
  );
  return "downloaded";
}

/** Whether a saved puzzle.md already includes the second part. */
function hasPartTwo(markdown: string): boolean {
  return /^## Part Two/m.test(markdown);
}

/**
 * Download the puzzle page and save it as puzzle.md. Returns false if that
 * failed. `sessionWorked` is whether the site has just accepted the session,
 * which rules out an expired cookie as the reason for a missing part 2.
 */
async function fetchPuzzle(
  dir: string,
  options: FetchOptions,
  sessionWorked: boolean,
): Promise<boolean> {
  const { paint, write, year, day, root, now } = options;
  const path = join(dir, "puzzle.md");
  const shown = relative(root, path);
  const url = puzzleUrl(year, day);
  const signedIn = options.session !== undefined;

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

  const result = await get(url, "puzzle", options);
  if (!result.ok) {
    write(`  ${paint.red("!")} ${shown} not downloaded: ${result.problem}`);
    return false;
  }

  let puzzle: PuzzleMarkdown | undefined;
  try {
    puzzle = puzzleToMarkdown(result.body, url);
  } catch {
    write(
      `  ${paint.red("!")} ${shown} not written: could not convert the page`,
    );
    return false;
  }
  if (puzzle === undefined) {
    write(
      `  ${paint.red("!")} ${shown} not written: no puzzle text found on ${url}`,
    );
    return false;
  }

  // Never swap a copy that has part 2 for one that does not. Part 2 is only
  // shown to a logged-in user who has solved part 1, so losing it means the
  // site no longer recognises the session.
  if (
    puzzle.parts < 2 &&
    existsSync(path) &&
    hasPartTwo(readFileSync(path, "utf8"))
  ) {
    const kept = `${shown} kept as it is: it already has part 2, but the site returned the logged-out page (part 1 only), so AOC_SESSION is missing or has expired`;
    // With a session set this is a rejected cookie; without one, nothing new.
    write(signedIn ? `  ${paint.red("!")} ${kept}` : paint.dim(`  = ${kept}`));
    // Count this as a fetch, so the once-a-minute limit still applies.
    utimesSync(path, now, now);
    return !signedIn;
  }

  writeFileSync(path, puzzle.markdown);
  if (puzzle.parts >= 2) {
    write(`  ${paint.green("+")} ${shown} written (parts 1 and 2)`);
  } else if (!signedIn) {
    write(
      `  ${paint.green("+")} ${shown} written (part 1 only: the part 2 text needs AOC_SESSION)`,
    );
  } else {
    const again = `Run \`bun aoc fetch ${day}\` again once part 1 is solved to add part 2.`;
    const expired =
      "If it is solved already, the cookie in AOC_SESSION has probably expired.";
    write(`  ${paint.green("+")} ${shown} written (part 1)`);
    write(paint.dim(`      ${sessionWorked ? again : `${again} ${expired}`}`));
  }
  return true;
}

/** The "not unlocked yet" notice for a day, or undefined once it has unlocked. */
export function lockedNotice(
  year: number,
  day: number,
  now: Date,
): string | undefined {
  if (isUnlocked(year, day, now)) return undefined;
  const unlock = unlockTime(year, day);
  const wait = formatWait(unlock.getTime() - now.getTime());
  const when = unlock.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `Day ${day} unlocks in ${wait} (${when}, your time). Nothing was requested from adventofcode.com.`;
}

/**
 * Fetch whatever is missing for a day. The day folder must already exist.
 * Prints what it did and never throws for network, HTTP or page problems.
 */
export async function fetchDay(given: FetchOptions): Promise<FetchStatus> {
  // The last line of defence for the cookie: whatever ends up in a message
  // (an error from the HTTP library, say), the token is blanked out first.
  const options: FetchOptions = {
    ...given,
    write: (text) => given.write(redact(text, given.session)),
  };
  const { root, year, day, now, session, paint, write } = options;
  const dir = dayDir(root, day);

  const locked = lockedNotice(year, day, now);
  if (locked !== undefined) {
    write(paint.yellow(locked));
    return "locked";
  }

  // Checked before any header is built, and reported without quoting it.
  if (session !== undefined && !isSendableSession(session)) {
    write(
      paint.red(
        "AOC_SESSION contains characters that cannot be sent (a space, a line break, or anything that is not plain ASCII). Copy the cookie value again; .env.example explains where to find it. Nothing was requested from adventofcode.com.",
      ),
    );
    return "failed";
  }

  // One after the other, not in parallel: be a light touch on the server.
  const input = await fetchInput(dir, options);
  if (input === "unreachable") {
    // A dead connection should cost one timeout, not two.
    const puzzle = relative(root, join(dir, "puzzle.md"));
    write(paint.dim(`  ○ ${puzzle} skipped: the site could not be reached`));
    return "failed";
  }

  const puzzleOk = await fetchPuzzle(dir, options, input === "downloaded");
  if (input === "failed" || !puzzleOk) return "failed";
  return input === "no-session" ? "no-session" : "done";
}
