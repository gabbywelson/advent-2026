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

  Run it from the repository root: that is where .env and bunfig.toml are read.

Run options
  -p, --part <1|2>   Run only that part
  -e, --example      Examples only (skip input.txt)
  -i, --input        input.txt only (even if an example is failing)
  -w, --watch        Re-run whenever the solution, lib/ or the day's txt files change

Fetch options
  -f, --force        Refresh puzzle.md even if it was fetched in the last minute

Day
  A number from 1 to ${MAX_DAY}. Without one:
    run, fetch   today's puzzle during December (US Eastern time) if its folder
                 exists, otherwise the newest folder in days/
    new          today's puzzle during December, otherwise the day after the
                 newest folder in days/

Result marks
  ✔ matches the expected answer     ✖ differs from the expected answer
  ? ran, no expected answer yet     - returned undefined (not implemented)
  ! threw an error                  ○ skipped

Environment (.env is loaded automatically)
  AOC_SESSION      adventofcode.com session cookie: needed to download input.txt
                   and the part 2 text of puzzle.md
  AOC_YEAR         Event year, from 2015 to this year (default 2026)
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
};

const SHORT_FLAGS: Record<string, string> = {
  p: "--part",
  e: "--example",
  i: "--input",
  w: "--watch",
  f: "--force",
  h: "--help",
};

/** Long flags that are on or off, and so cannot be given a value. */
const BOOLEAN_FLAGS = new Set([
  "--example",
  "--examples",
  "--input",
  "--watch",
  "--force",
  "--help",
]);

const SUBCOMMANDS = ["new", "fetch"];

/**
 * Rewrite short flags to their long form so one loop can handle both:
 * "-ew" -> "--example", "--watch";  "-p2" -> "--part", "2";  "--part=2" -> "--part", "2".
 * Any other "--flag=value" is left whole, so it can be reported as it was typed.
 */
function expand(argv: string[]): string[] {
  const out: string[] = [];
  for (const arg of argv) {
    if (arg.startsWith("--part=")) {
      out.push("--part", arg.slice("--part=".length));
    } else if (arg.startsWith("--")) {
      out.push(arg);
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
  };
  const positional: string[] = [];

  const args = expand(argv);
  // Asking for help wins over anything else that is wrong with the line.
  if (args.includes("--help") || args[0] === "help") return { kind: "help" };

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
      default: {
        const flag = arg.split("=")[0];
        if (arg.includes("=") && BOOLEAN_FLAGS.has(flag)) {
          return error(`${flag} takes no value`);
        }
        if (arg.startsWith("-")) return error(`Unknown option "${arg}"`);
        positional.push(arg);
      }
    }
  }

  if (positional.includes("help")) return { kind: "help" };

  const first = positional[0];
  const isSubcommand = SUBCOMMANDS.includes(first);
  const rest = isSubcommand ? positional.slice(1) : positional;

  // "bun aoc 5 new": right words, wrong order.
  const misplaced = rest.find((word) => SUBCOMMANDS.includes(word));
  if (misplaced !== undefined && !isSubcommand) {
    const others = positional.filter((word) => word !== misplaced);
    return error(
      `put the command first: ${["bun aoc", misplaced, ...others].join(" ")}`,
    );
  }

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
