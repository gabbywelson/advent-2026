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

import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { type Command, HELP, parseArgs, runArgs } from "./args.ts";
import {
  dateInNewYork,
  dayDir,
  defaultDay,
  defaultNewDay,
  FIRST_YEAR,
  listDays,
  pad,
  parseYear,
} from "./days.ts";
import {
  cleanSession,
  DEFAULT_USER_AGENT,
  type FetchStatus,
  fetchDay,
  lockedNotice,
} from "./fetch.ts";
import { type Paint, painter, shouldUseColor } from "./format.ts";
import { runDay } from "./run.ts";
import { nextSteps, scaffoldDay } from "./scaffold.ts";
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
  // "no-session" is not a failure: pasting the input by hand is a normal way
  // to work. Asking for a puzzle that is not out yet is.
  if (status === "locked" || status === "failed") process.exitCode = 1;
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

  if (result.created.length === 0) {
    write(
      `Day ${day} (${year}) is already set up in ${folder}. Start solving: bun aoc ${day} -w`,
    );
    // A folder made before the puzzle unlocked still needs its downloads.
    const input = join(result.dir, "input.txt");
    const hasInput =
      existsSync(input) && readFileSync(input, "utf8").trim() !== "";
    if (!hasInput || !existsSync(join(result.dir, "puzzle.md"))) {
      write(
        paint.dim(
          `Its input or puzzle text is still missing: bun aoc fetch ${day}`,
        ),
      );
    }
    return;
  }

  write(paint.bold(`Day ${day} (${year}) in ${relative(root, result.dir)}`));
  for (const name of result.created) {
    write(`  ${paint.green("+")} ${folder}/${name}`);
  }
  for (const name of result.kept) {
    write(paint.dim(`  = ${folder}/${name} already exists, left untouched`));
  }

  // Only talk to the site when there is a session to fetch the input with.
  // Without one, still say so if the puzzle is not out yet.
  let fetched: FetchStatus;
  if (context.session !== undefined) {
    fetched = await fetchDay({ ...context, day, force: false, http: fetch });
  } else {
    const locked = lockedNotice(year, day, now);
    if (locked !== undefined) write(paint.yellow(locked));
    fetched = locked === undefined ? "no-session" : "locked";
  }
  // The folder is ready either way, so a puzzle that is simply not out yet is
  // fine here. A download that was tried and went wrong is not.
  if (fetched === "failed") process.exitCode = 1;

  const hasPuzzle = existsSync(join(result.dir, "puzzle.md"));
  write("\nNext steps");
  nextSteps({ year, day, fetched, hasPuzzle }).forEach((step, index) => {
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

  const now = new Date();
  const yearSetting = setting("AOC_YEAR") ?? "2026";
  const year = parseYear(yearSetting, now);
  if (year === undefined) {
    write(
      paint.red(
        `AOC_YEAR must be a four-digit year from ${FIRST_YEAR} to ${dateInNewYork(now).year} (got "${yearSetting}")`,
      ),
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
    session: cleanSession(process.env.AOC_SESSION),
    userAgent: setting("AOC_USER_AGENT") ?? DEFAULT_USER_AGENT,
    now,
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
