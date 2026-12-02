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
 *   ? input.txt    1337  (2.10ms)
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
      return `  ${mark} ${name}  ${answer}  ${time(outcome.ms)}`;
    }

    case "fail": {
      const mark = paint.red("✖");
      if (isMultiline(outcome.answer) || isMultiline(outcome.expected)) {
        return [
          `  ${mark} ${name}  ${time(outcome.ms)}`,
          `${detail}${paint.red("got:")}`,
          ...indentBlock(String(outcome.answer), detail),
          `${detail}${paint.dim("expected:")}`,
          ...indentBlock(String(outcome.expected), detail),
        ].join("\n");
      }
      const answer = paint.red(paint.bold(String(outcome.answer)));
      return `  ${mark} ${name}  ${answer}  expected ${paint.bold(String(outcome.expected))}  ${time(outcome.ms)}`;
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
