/** Turning `bun aoc ...` arguments into a command. Pure: no I/O. */

/** Which of a day's files to run against. */
export type RunMode = "all" | "examples" | "input";

export type Command =
  | {
      kind: "run";
      day?: number;
      part?: 1 | 2;
      mode: RunMode;
      watch: boolean;
    }
  | { kind: "new"; day?: number }
  | { kind: "fetch"; day?: number; force: boolean }
  | { kind: "help" }
  | { kind: "error"; message: string };

export const MAX_DAY = 25;

export const HELP = `Advent of Code runner

Usage
  bun aoc [day] [options]   Run a day's solution against its cases
  bun aoc new [day]         Create days/NN from the template
  bun aoc fetch [day]       Download input.txt and puzzle.md for a day
  bun aoc help              Show this help

Run options
  -p, --part <1|2>   Run only that part
  -e, --example      Examples only (skip input.txt)
  -i, --input        input.txt only (even if an example is failing)
  -w, --watch        Re-run whenever the solution, lib/ or the day's txt files change

Fetch options
  -f, --force        Refresh puzzle.md even if it was fetched in the last minute

Day
  A number from 1 to ${MAX_DAY}. Without one: today's puzzle during December
  (US Eastern time) if its folder exists, otherwise the newest folder in days/.

Result marks
  ✔ matches the expected answer     ✖ differs from the expected answer
  ? ran, no expected answer yet     - returned undefined (not implemented)
  ! threw an error                  ○ skipped

Environment (.env is loaded automatically)
  AOC_SESSION      adventofcode.com session cookie, needed to download input.txt
  AOC_YEAR         Event year (default 2026)
  AOC_USER_AGENT   User-Agent sent to adventofcode.com (add a way to contact you)
`;

/** "7" or "07" -> 7. Anything that is not a day from 1 to 25 -> undefined. */
export function parseDay(text: string): number | undefined {
  if (!/^\d{1,2}$/.test(text)) return undefined;
  const day = Number(text);
  return day >= 1 && day <= MAX_DAY ? day : undefined;
}

type Flags = {
  part?: 1 | 2;
  example: boolean;
  input: boolean;
  watch: boolean;
  force: boolean;
  help: boolean;
};

const SHORT_FLAGS: Record<string, string> = {
  p: "--part",
  e: "--example",
  i: "--input",
  w: "--watch",
  f: "--force",
  h: "--help",
};

/**
 * Rewrite short flags to their long form so one loop can handle both:
 * "-ew" -> "--example", "--watch";  "-p2" -> "--part", "2";  "--part=2" -> "--part", "2".
 */
function expand(argv: string[]): string[] {
  const out: string[] = [];
  for (const arg of argv) {
    if (arg.startsWith("--")) {
      const equals = arg.indexOf("=");
      if (equals === -1) out.push(arg);
      else out.push(arg.slice(0, equals), arg.slice(equals + 1));
    } else if (/^-[a-zA-Z]/.test(arg)) {
      for (let i = 1; i < arg.length; i++) {
        const letter = arg[i];
        out.push(SHORT_FLAGS[letter] ?? `-${letter}`);
        // "-p2": whatever follows -p is its value.
        if (letter === "p" && i + 1 < arg.length) {
          out.push(arg.slice(i + 1));
          break;
        }
      }
    } else {
      out.push(arg);
    }
  }
  return out;
}

function error(message: string): Command {
  return { kind: "error", message };
}

/**
 * Parse everything after `bun aoc`.
 *
 * @example
 * parseArgs(["3", "-p", "2", "-w"])
 * // { kind: "run", day: 3, part: 2, mode: "all", watch: true }
 */
export function parseArgs(argv: string[]): Command {
  const flags: Flags = {
    example: false,
    input: false,
    watch: false,
    force: false,
    help: false,
  };
  const positional: string[] = [];

  const args = expand(argv);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    switch (arg) {
      case "--part": {
        const value = args[++i];
        if (value !== "1" && value !== "2") {
          return error(
            `--part needs 1 or 2 (got ${value === undefined ? "nothing" : `"${value}"`})`,
          );
        }
        flags.part = value === "1" ? 1 : 2;
        break;
      }
      case "--example":
      case "--examples":
        flags.example = true;
        break;
      case "--input":
        flags.input = true;
        break;
      case "--watch":
        flags.watch = true;
        break;
      case "--force":
        flags.force = true;
        break;
      case "--help":
        flags.help = true;
        break;
      default:
        if (arg.startsWith("-")) return error(`Unknown option "${arg}"`);
        positional.push(arg);
    }
  }

  if (flags.help || positional[0] === "help") return { kind: "help" };

  const first = positional[0];
  const isSubcommand = first === "new" || first === "fetch";
  const rest = isSubcommand ? positional.slice(1) : positional;

  if (rest.length > 1) {
    return error(`Unexpected extra argument "${rest[1]}"`);
  }

  let day: number | undefined;
  if (rest.length === 1) {
    day = parseDay(rest[0]);
    if (day === undefined) {
      return error(
        isSubcommand
          ? `"${rest[0]}" is not a day (expected a number from 1 to ${MAX_DAY})`
          : `"${rest[0]}" is not a day (1 to ${MAX_DAY}) or a command (new, fetch, help)`,
      );
    }
  }

  const runFlagUsed =
    flags.part !== undefined || flags.example || flags.input || flags.watch;

  if (first === "new") {
    if (runFlagUsed || flags.force) return error("new takes no options");
    return { kind: "new", day };
  }

  if (first === "fetch") {
    if (runFlagUsed) return error("fetch only takes --force");
    return { kind: "fetch", day, force: flags.force };
  }

  if (flags.force) return error("--force only applies to fetch");
  if (flags.example && flags.input) {
    return error("--example and --input are opposites; pick one");
  }

  return {
    kind: "run",
    day,
    part: flags.part,
    mode: flags.example ? "examples" : flags.input ? "input" : "all",
    watch: flags.watch,
  };
}

/**
 * The arguments for the watched child process: the same run, with the day
 * spelled out (so it cannot drift at midnight) and without --watch.
 */
export function runArgs(command: {
  day: number;
  part?: 1 | 2;
  mode: RunMode;
}): string[] {
  const args = [String(command.day)];
  if (command.part !== undefined) args.push("--part", String(command.part));
  if (command.mode === "examples") args.push("--example");
  if (command.mode === "input") args.push("--input");
  return args;
}
