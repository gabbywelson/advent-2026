/** Turning results into the lines `bun aoc` prints. Pure: returns strings. */

import { sep } from "node:path";
import type { Answer } from "@lib/aoc.ts";

/** What happened when one part ran against one file. */
export type Outcome =
  | { kind: "pass"; answer: Answer; ms: number }
  | { kind: "fail"; answer: Answer; expected: Answer; ms: number }
  | { kind: "unchecked"; answer: Answer; ms: number }
  | { kind: "todo" }
  | { kind: "threw"; error: unknown; ms: number }
  | { kind: "skipped"; reason: string };

export type Paint = Record<
  "green" | "red" | "yellow" | "cyan" | "dim" | "bold",
  (text: string) => string
>;

/** Colour only for a real terminal, and never when NO_COLOR is set. */
export function shouldUseColor(
  stream: { isTTY?: boolean },
  env: Record<string, string | undefined>,
): boolean {
  const noColor = env.NO_COLOR !== undefined && env.NO_COLOR !== "";
  return stream.isTTY === true && !noColor;
}

export function painter(enabled: boolean): Paint {
  const wrap = (open: number, close: number) => (text: string) =>
    enabled ? `\x1b[${open}m${text}\x1b[${close}m` : text;
  return {
    green: wrap(32, 39),
    red: wrap(31, 39),
    yellow: wrap(33, 39),
    cyan: wrap(36, 39),
    dim: wrap(2, 22),
    bold: wrap(1, 22),
  };
}

/** 0.0421 -> "42µs", 3.456 -> "3.46ms", 250.4 -> "250ms", 1234 -> "1.23s", 75000 -> "1m 15s" */
export function formatDuration(ms: number): string {
  if (ms < 1) return `${Math.round(ms * 1000)}µs`;
  if (ms < 10) return `${ms.toFixed(2)}ms`;
  if (ms < 100) return `${ms.toFixed(1)}ms`;
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`;
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}

const MAX_FRAMES = 6;

/**
 * The stack frames worth showing for an error thrown by a solution: only the
 * ones in days/ or lib/, with paths made relative, repeats collapsed (deep
 * recursion repeats the same frame hundreds of times) and capped in number.
 */
export function trimStack(error: unknown, root: string): string[] {
  if (!(error instanceof Error) || typeof error.stack !== "string") return [];
  const userCode = [`${root}${sep}days${sep}`, `${root}${sep}lib${sep}`];

  const frames = error.stack
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at "))
    .filter((line) => userCode.some((prefix) => line.includes(prefix)))
    .map((line) => line.replaceAll(`${root}${sep}`, ""));

  const collapsed: { frame: string; count: number }[] = [];
  for (const frame of frames) {
    const last = collapsed.at(-1);
    if (last?.frame === frame) last.count++;
    else collapsed.push({ frame, count: 1 });
  }

  const shown = collapsed
    .slice(0, MAX_FRAMES)
    .map(({ frame, count }) => (count > 1 ? `${frame}  (x${count})` : frame));
  const hidden = collapsed.length - shown.length;
  if (hidden > 0) shown.push(`... ${hidden} more`);
  return shown;
}

/** "TypeError: x is not a function", or the thrown value itself if it is not an Error. */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message === ""
      ? error.name
      : `${error.name}: ${error.message}`;
  }
  return `threw ${typeof error === "string" ? JSON.stringify(error) : String(error)}`;
}

function isMultiline(answer: Answer): boolean {
  return typeof answer === "string" && answer.includes("\n");
}

function indentBlock(text: string, indent: string): string[] {
  return text.split("\n").map((line) => `${indent}${line}`);
}

function hasOuterWhitespace(answer: Answer): boolean {
  return typeof answer === "string" && answer !== answer.trim();
}

/**
 * A warning for a number JavaScript cannot be trusted with as an answer, or
 * undefined when the answer is fine. Puzzle answers are whole numbers, and a
 * `number` is only exact up to Number.MAX_SAFE_INTEGER (2^53 - 1).
 *
 * @example
 * numberNote(2 ** 53 + 2)   // "past 2^53, precision is lost; use BigInt"
 * numberNote(42)            // undefined
 */
export function numberNote(answer: Answer): string | undefined {
  if (typeof answer !== "number" || Number.isSafeInteger(answer)) {
    return undefined;
  }
  if (Number.isNaN(answer)) return "NaN is not a number";
  if (!Number.isFinite(answer)) return "not a finite number";
  if (!Number.isInteger(answer)) return "not a whole number";
  return "past 2^53, precision is lost; use BigInt";
}

export type FormatOptions = {
  paint: Paint;
  /** Repo root, used to shorten paths in stack traces. */
  root: string;
  /** Width to pad file names to, so answers line up. */
  fileWidth: number;
};

/**
 * The line(s) for one result.
 *
 * @example
 *   ✔ example.txt  42  (0.31ms)
 *   ✖ example.txt  41  expected 42  (0.28ms)
 *   ✖ example.txt  "42 "  expected "42"  (differs only in whitespace)  (0.28ms)
 *   ? input.txt    1337  (2.10ms)
 *   ? input.txt    9007199254740992  (2.10ms)  past 2^53, precision is lost; use BigInt
 *   - input.txt    not implemented
 */
export function formatResult(
  file: string,
  outcome: Outcome,
  { paint, root, fileWidth }: FormatOptions,
): string {
  const name = file.padEnd(fileWidth);
  const time = (ms: number) => paint.dim(`(${formatDuration(ms)})`);
  const detail = "      ";
  /** The end of a one-line result: the time, then a warning if the number needs one. */
  const tail = (answer: Answer, ms: number) => {
    const note = numberNote(answer);
    return note === undefined ? time(ms) : `${time(ms)}  ${paint.dim(note)}`;
  };

  switch (outcome.kind) {
    case "pass":
    case "unchecked": {
      const mark =
        outcome.kind === "pass" ? paint.green("✔") : paint.yellow("?");
      if (isMultiline(outcome.answer)) {
        return [
          `  ${mark} ${name}  ${time(outcome.ms)}`,
          ...indentBlock(String(outcome.answer), detail),
        ].join("\n");
      }
      const answer = paint.bold(String(outcome.answer));
      return `  ${mark} ${name}  ${answer}  ${tail(outcome.answer, outcome.ms)}`;
    }

    case "fail": {
      const mark = paint.red("✖");
      const got = String(outcome.answer);
      const expected = String(outcome.expected);
      // "42 " and "42" look the same on screen, so show the quotes.
      const onlyWhitespace = got.trim() === expected.trim();
      const quote =
        onlyWhitespace ||
        hasOuterWhitespace(outcome.answer) ||
        hasOuterWhitespace(outcome.expected);
      const note = onlyWhitespace
        ? `  ${paint.yellow("(differs only in whitespace)")}`
        : "";

      if (onlyWhitespace && (isMultiline(got) || isMultiline(expected))) {
        return [
          `  ${mark} ${name}${note}  ${time(outcome.ms)}`,
          `${detail}${paint.red("got:")}      ${JSON.stringify(got)}`,
          `${detail}${paint.dim("expected:")} ${JSON.stringify(expected)}`,
        ].join("\n");
      }
      if (isMultiline(got) || isMultiline(expected)) {
        return [
          `  ${mark} ${name}  ${time(outcome.ms)}`,
          `${detail}${paint.red("got:")}`,
          ...indentBlock(got, detail),
          `${detail}${paint.dim("expected:")}`,
          ...indentBlock(expected, detail),
        ].join("\n");
      }
      const show = (text: string) => (quote ? JSON.stringify(text) : text);
      const answer = paint.red(paint.bold(show(got)));
      return `  ${mark} ${name}  ${answer}  expected ${paint.bold(show(expected))}${note}  ${tail(outcome.answer, outcome.ms)}`;
    }

    case "todo":
      return paint.dim(`  - ${name}  not implemented`);

    case "threw": {
      const frames = trimStack(outcome.error, root).map((frame) =>
        paint.dim(`${detail}${frame}`),
      );
      const [headline, ...more] = describeError(outcome.error).split("\n");
      return [
        `  ${paint.red("!")} ${name}  ${paint.red(headline)}  ${time(outcome.ms)}`,
        ...more.map((line) => `${detail}${paint.red(line)}`),
        ...frames,
      ].join("\n");
    }

    case "skipped":
      return paint.dim(`  ○ ${name}  ${outcome.reason}`);
  }
}

/** Shorten absolute paths inside a block of text (used for load errors). */
export function relativisePaths(text: string, root: string): string {
  return text.replaceAll(`${root}${sep}`, "");
}
