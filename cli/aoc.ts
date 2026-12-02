/**
 * `bun aoc` entry point. This file only wires the pieces together:
 *
 *   args.ts      command-line arguments -> a Command
 *   days.ts      day folders, default day, unlock times
 *   run.ts       run a solution against its cases   (cases.ts, format.ts)
 *   scaffold.ts  `new`: create a day folder from template/
 *   fetch.ts     `fetch`: download input.txt and puzzle.md   (html.ts)
 *   watch.ts     `-w`: re-run under `bun --watch`
 *
 * Nothing on these paths calls process.exit(): that would kill watch mode.
 * Failures set process.exitCode instead.
 */

import { existsSync, realpathSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { type Command, HELP, parseArgs, runArgs } from "./args.ts";
import {
  dayDir,
  defaultDay,
  defaultNewDay,
  listDays,
  pad,
  puzzleUrl,
} from "./days.ts";
import { DEFAULT_USER_AGENT, fetchDay } from "./fetch.ts";
import { type Paint, painter, shouldUseColor } from "./format.ts";
import { runDay } from "./run.ts";
import { scaffoldDay } from "./scaffold.ts";
import { startWatching, WATCH_ENV } from "./watch.ts";

type Context = {
  /** Repo root. AOC_ROOT overrides it so tests can use a throwaway folder. */
  root: string;
  year: number;
  session: string | undefined;
  userAgent: string;
  now: Date;
  paint: Paint;
  write: (text: string) => void;
};

/** An env var's value, with unset and blank both meaning "not set". */
function setting(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value === undefined || value === "" ? undefined : value;
}

function fail(context: Context, message: string): void {
  context.write(context.paint.red(message));
  process.exitCode = 1;
}

async function run(
  command: Extract<Command, { kind: "run" }>,
  context: Context,
): Promise<void> {
  const { root, year, now, paint, write } = context;
  const day = command.day ?? defaultDay(listDays(root), now, year);
  if (day === undefined) {
    return fail(context, "No day folders yet. Create one with: bun aoc new");
  }
  if (!existsSync(dayDir(root, day))) {
    return fail(
      context,
      `days/${pad(day)} does not exist. Create it with: bun aoc new ${day}`,
    );
  }

  const watching = process.env[WATCH_ENV] === "1";
  if (command.watch && !watching) {
    return startWatching(import.meta.path, runArgs({ ...command, day }));
  }

  if (watching) {
    const time = new Date().toLocaleTimeString("en-GB");
    write(paint.dim(`\n── ${time} ${"─".repeat(48)}`));
  }

  const { failed } = await runDay({
    root,
    year,
    day,
    part: command.part,
    mode: command.mode,
    paint,
    write,
  });
  if (failed) process.exitCode = 1;

  if (watching) write(paint.dim("\nWatching for changes. Ctrl-C to stop."));
}

async function fetchCommand(
  command: Extract<Command, { kind: "fetch" }>,
  context: Context,
): Promise<void> {
  const { root, year, now } = context;
  const day = command.day ?? defaultDay(listDays(root), now, year);
  if (day === undefined) {
    return fail(context, "No day folders yet. Create one with: bun aoc new");
  }
  if (!existsSync(dayDir(root, day))) {
    return fail(
      context,
      `days/${pad(day)} does not exist. Create it with: bun aoc new ${day} (that fetches too)`,
    );
  }

  context.write(context.paint.bold(`Fetching day ${day} (${year})`));
  const status = await fetchDay({
    ...context,
    day,
    force: command.force,
    http: fetch,
  });
  if (status !== "done") process.exitCode = 1;
}

async function newCommand(
  command: Extract<Command, { kind: "new" }>,
  context: Context,
): Promise<void> {
  const { root, year, now, paint, write } = context;
  const day = command.day ?? defaultNewDay(listDays(root), now, year);
  const folder = `days/${pad(day)}`;

  const result = scaffoldDay({
    root,
    templateDir: join(import.meta.dir, "template"),
    year,
    day,
  });

  write(paint.bold(`Day ${day} (${year}) in ${relative(root, result.dir)}`));
  for (const name of result.created) {
    write(`  ${paint.green("+")} ${folder}/${name}`);
  }
  for (const name of result.kept) {
    write(paint.dim(`  = ${folder}/${name} already exists, left untouched`));
  }

  // Only talk to the site when there is a session to fetch the input with.
  const fetched =
    context.session === undefined
      ? "no-session"
      : await fetchDay({ ...context, day, force: false, http: fetch });

  const url = puzzleUrl(year, day);
  const inputStep = {
    done: undefined,
    locked: `When it unlocks, download your input and the puzzle text: bun aoc fetch ${day}`,
    incomplete: `Something could not be downloaded (see above). Try again with \`bun aoc fetch ${day}\`, or paste your input into ${folder}/input.txt`,
    "no-session": `Paste your input from ${url}/input into ${folder}/input.txt`,
  }[fetched];

  const steps = [
    fetched === "done"
      ? `Read the puzzle: ${folder}/puzzle.md (or ${url})`
      : `Read the puzzle: ${url}`,
    `Paste the example from the puzzle text into ${folder}/example.txt`,
    `Put the example's expected answer in \`cases\` at the top of ${folder}/solution.ts`,
    ...(inputStep === undefined ? [] : [inputStep]),
    `Start solving: bun aoc ${day} -w`,
  ];
  write("\nNext steps");
  steps.forEach((step, index) => {
    write(`  ${index + 1}. ${step}`);
  });

  if (fetched === "no-session") {
    write(
      paint.dim(
        `\nTip: with AOC_SESSION set in .env (see .env.example) the input is downloaded for you.\n     \`bun aoc fetch ${day}\` saves the puzzle text to ${folder}/puzzle.md either way.`,
      ),
    );
  }
}

async function main(): Promise<void> {
  const paint = painter(shouldUseColor(process.stdout, process.env));
  const write = (text: string) => console.log(text);
  const command = parseArgs(process.argv.slice(2));

  if (command.kind === "help") {
    write(HELP);
    return;
  }
  if (command.kind === "error") {
    write(paint.red(command.message));
    write("Run `bun aoc help` to see what is available.");
    process.exitCode = 1;
    return;
  }

  const yearSetting = setting("AOC_YEAR") ?? "2026";
  const year = Number(yearSetting);
  if (!Number.isInteger(year) || year < 2015) {
    write(
      paint.red(`AOC_YEAR must be a year such as 2026 (got "${yearSetting}")`),
    );
    process.exitCode = 1;
    return;
  }

  // realpath: stack traces use real paths, and they are shortened by matching
  // against the root (on macOS /tmp is a symlink to /private/tmp, for example).
  const root = resolve(setting("AOC_ROOT") ?? join(import.meta.dir, ".."));
  const context: Context = {
    root: existsSync(root) ? realpathSync(root) : root,
    year,
    session: setting("AOC_SESSION"),
    userAgent: setting("AOC_USER_AGENT") ?? DEFAULT_USER_AGENT,
    now: new Date(),
    paint,
    write,
  };

  switch (command.kind) {
    case "run":
      return run(command, context);
    case "new":
      return newCommand(command, context);
    case "fetch":
      return fetchCommand(command, context);
  }
}

await main();
