/**
 * End-to-end tests: each one runs the real `bun cli/aoc.ts` as a separate
 * process against a throwaway folder and checks what a user would see: the
 * output, the exit code and the files.
 *
 * Nothing here can reach adventofcode.com:
 *   - the process runs in the throwaway folder, so the repo's .env is not read
 *   - AOC_SESSION is set (to nothing, unless a test says otherwise)
 *   - `fetch` is replaced before the CLI starts by SITE_STUB below, which
 *     prints one "REQUEST ..." line per call and answers from memory
 */

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
} from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HELP } from "./args.ts";
import { dateInNewYork, isUnlocked, pad } from "./days.ts";

const CLI = join(import.meta.dir, "aoc.ts");

/** A year whose puzzles all unlocked long ago, so today's date never matters. */
const PAST_YEAR = "2015";

/** The session the stub site accepts. Any other one is turned away. */
const GOOD_SESSION = "good-session-token";

/**
 * Loaded with `bun --preload` in front of the CLI. A stand-in for the site:
 * a synthetic puzzle page for everyone, an input for GOOD_SESSION only.
 */
const SITE_STUB = `
globalThis.fetch = async (url, init) => {
  const cookie = init?.headers?.Cookie;
  console.log("REQUEST " + url + (cookie === undefined ? " (no cookie)" : " (cookie)"));
  const reply = (status, body) => ({ status, text: async () => body });
  if (String(url).endsWith("/input")) {
    return cookie === "session=${GOOD_SESSION}"
      ? reply(200, "3\\n4\\n")
      : reply(400, "Puzzle inputs differ by user.  Please log in to get your puzzle input.");
  }
  return reply(200, '<main><article class="day-desc"><h2>--- Day 1: Toy Puzzle ---</h2><p>Count the lines.</p></article></main>');
};
`;

/** part 1 counts the lines, part 2 counts the characters. */
const SOLVER = `
export function part1(input: string) { return input.split("\\n").length; }
export function part2(input: string) { return input.length; }
`;

let stubPath: string;
const roots: string[] = [];

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), "aoc-stub-"));
  roots.push(dir);
  stubPath = join(dir, "site-stub.js");
  writeFileSync(stubPath, SITE_STUB);
});
afterEach(() => {
  // Keep the first entry: the folder holding the stub, removed at the end.
  for (const root of roots.splice(1)) {
    rmSync(root, { recursive: true, force: true });
  }
});
afterAll(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

/** A throwaway repo root, with the given days: { 1: { "solution.ts": "..." } }. */
function tempRoot(days: Record<number, Record<string, string>> = {}): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "aoc-cli-")));
  roots.push(root);
  for (const [day, files] of Object.entries(days)) {
    const dir = join(root, "days", pad(Number(day)));
    mkdirSync(dir, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(dir, name), content);
    }
  }
  return root;
}

/** The environment every run gets. Nothing is inherited but PATH and HOME. */
function cliEnv(
  root: string,
  extra: Record<string, string>,
): Record<string, string> {
  return {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    NO_COLOR: "1",
    AOC_ROOT: root,
    AOC_YEAR: PAST_YEAR,
    AOC_SESSION: "",
    ...extra,
  };
}

/** Run `bun aoc <args>` in `root` and wait for it to finish. */
async function aoc(
  root: string,
  args: string[],
  env: Record<string, string> = {},
) {
  const child = Bun.spawn(
    [process.execPath, "--preload", stubPath, CLI, ...args],
    { cwd: root, env: cliEnv(root, env), stdout: "pipe", stderr: "pipe" },
  );
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  const lines = stdout.split("\n");
  return {
    exitCode,
    stderr,
    /** What the CLI printed, without the stub's own lines. */
    output: lines.filter((line) => !line.startsWith("REQUEST ")).join("\n"),
    /** One entry per request the CLI tried to make. */
    requests: lines.filter((line) => line.startsWith("REQUEST ")),
  };
}

const PASSING_DAY = {
  "solution.ts": `export const cases = [{ file: "example.txt", part1: 2, part2: 3 }];${SOLVER}`,
  "example.txt": "a\nb\n",
};

describe("bun aoc [day]", () => {
  test("a passing day exits 0", async () => {
    const root = tempRoot({ 1: PASSING_DAY });
    const { exitCode, output, stderr } = await aoc(root, ["1"]);

    expect(output).toContain(`Day 1 · ${PAST_YEAR} · days/01/solution.ts`);
    expect(output).toMatch(/✔ example\.txt {2}2 {2}\(/);
    expect(output).toMatch(/✔ example\.txt {2}3 {2}\(/);
    expect(output).not.toContain("✖");
    expect(stderr).toBe("");
    expect(exitCode).toBe(0);
  });

  test("a mismatch is marked ✖ and exits 1", async () => {
    const root = tempRoot({
      1: {
        ...PASSING_DAY,
        "solution.ts": `export const cases = [{ file: "example.txt", part1: 99, part2: 3 }];${SOLVER}`,
      },
    });
    const { exitCode, output } = await aoc(root, ["1"]);

    expect(output).toMatch(/✖ example\.txt {2}2 {2}expected 99 {2}\(/);
    expect(output).toMatch(/✔ example\.txt {2}3 {2}\(/);
    expect(exitCode).toBe(1);
  });

  test("a throw exits 1, and unanswered parts on their own do not", async () => {
    const throwing = tempRoot({
      1: {
        ...PASSING_DAY,
        "solution.ts": `export const cases = [{ file: "example.txt" }];
          export function part1() { throw new Error("boom"); }`,
      },
    });
    const threw = await aoc(throwing, ["1"]);
    expect(threw.output).toContain("! example.txt  Error: boom");
    expect(threw.exitCode).toBe(1);

    const blank = tempRoot({
      1: {
        ...PASSING_DAY,
        "solution.ts": `export const cases = [{ file: "example.txt" }];
          export function part1() { return undefined; }
          export function part2(input: string) { return input.length; }`,
      },
    });
    const unanswered = await aoc(blank, ["1"]);
    expect(unanswered.output).toContain("- example.txt  not implemented");
    expect(unanswered.output).toMatch(/\? example\.txt {2}3 {2}\(/);
    expect(unanswered.exitCode).toBe(0);
  });

  test("without a day, the newest folder runs", async () => {
    const root = tempRoot({
      1: PASSING_DAY,
      3: {
        "solution.ts": `export const cases = [{ file: "example.txt", part1: 1 }];${SOLVER}`,
        "example.txt": "only line\n",
      },
    });
    const { exitCode, output } = await aoc(root, []);

    expect(output).toContain(`Day 3 · ${PAST_YEAR} · days/03/solution.ts`);
    expect(output).not.toContain("Day 1");
    expect(exitCode).toBe(0);
  });

  test("a day with no folder says how to create it", async () => {
    const root = tempRoot({ 1: PASSING_DAY });
    const { exitCode, output } = await aoc(root, ["2"]);
    expect(output).toContain(
      "days/02 does not exist. Create it with: bun aoc new 2",
    );
    expect(exitCode).toBe(1);
  });

  test("watch mode starts one watcher, which knows it is being watched", async () => {
    const root = tempRoot({ 1: PASSING_DAY });
    const child = Bun.spawn([process.execPath, CLI, "1", "-w"], {
      cwd: root,
      env: cliEnv(root, {}),
      stdout: "pipe",
      stderr: "pipe",
    });

    // It never exits by itself: read until the first run has been printed.
    // If the watched process did not know it was one, it would start another
    // watcher instead of running, and this line would never come.
    const giveUp = setTimeout(() => child.kill(), 4_000);
    let output = "";
    const decoder = new TextDecoder();
    for await (const chunk of child.stdout) {
      output += decoder.decode(chunk, { stream: true });
      if (output.includes("Watching for changes")) break;
    }
    clearTimeout(giveUp);
    child.kill();
    await child.exited;

    expect(output).toMatch(/✔ example\.txt {2}2 {2}\(/);
    expect(output).toContain("Watching for changes. Ctrl-C to stop.");
    expect(output.match(/Day 1 · /g)).toHaveLength(1);
  });
});

describe("usage and settings", () => {
  test("a usage error exits 1 and points at help", async () => {
    const root = tempRoot({ 1: PASSING_DAY });
    const { exitCode, output } = await aoc(root, ["1", "--nope"]);

    expect(output).toContain('Unknown option "--nope"');
    expect(output).toContain("Run `bun aoc help` to see what is available.");
    expect(output).not.toContain("Day 1");
    expect(exitCode).toBe(1);
  });

  test("help prints the help text and exits 0, even next to a mistake", async () => {
    const root = tempRoot();
    for (const args of [["help"], ["--nope", "-h"]]) {
      const { exitCode, output } = await aoc(root, args);
      expect(output).toBe(`${HELP}\n`);
      expect(exitCode).toBe(0);
    }
  });

  test("AOC_YEAR must be four digits, from 2015 to this year", async () => {
    const root = tempRoot({ 1: PASSING_DAY });
    const thisYear = dateInNewYork(new Date()).year;

    for (const year of ["1999", "20266", "26", "next", String(thisYear + 1)]) {
      const { exitCode, output } = await aoc(root, ["1"], { AOC_YEAR: year });
      expect(output).toBe(
        `AOC_YEAR must be a four-digit year from 2015 to ${thisYear} (got "${year}")\n`,
      );
      expect(exitCode).toBe(1);
    }

    const current = await aoc(root, ["1"], { AOC_YEAR: String(thisYear) });
    expect(current.output).toContain(`Day 1 · ${thisYear}`);
    expect(current.exitCode).toBe(0);
  });
});

describe("bun aoc new", () => {
  test("creates the three files and says to paste the input", async () => {
    const root = tempRoot();
    const { exitCode, output, requests } = await aoc(root, ["new", "4"]);

    expect(readdirSync(join(root, "days", "04")).sort()).toEqual([
      "example.txt",
      "input.txt",
      "solution.ts",
    ]);
    expect(readFileSync(join(root, "days/04/solution.ts"), "utf8")).toContain(
      `https://adventofcode.com/${PAST_YEAR}/day/4`,
    );
    for (const name of ["solution.ts", "example.txt", "input.txt"]) {
      expect(output).toContain(`  + days/04/${name}`);
    }
    expect(output).toContain("Next steps");
    expect(output).toContain(
      `  4. Paste your input from https://adventofcode.com/${PAST_YEAR}/day/4/input into days/04/input.txt`,
    );
    expect(output).toContain("  5. Start solving: bun aoc 4 -w");
    // No session, so nothing to download: the site is left alone.
    expect(requests).toEqual([]);
    expect(exitCode).toBe(0);
  });

  test("without a day, makes the one after the newest folder", async () => {
    const root = tempRoot({ 1: PASSING_DAY, 2: PASSING_DAY });
    const { exitCode, output } = await aoc(root, ["new"]);

    expect(output).toContain(`Day 3 (${PAST_YEAR}) in days/03`);
    expect(existsSync(join(root, "days/03/solution.ts"))).toBe(true);
    expect(exitCode).toBe(0);
  });

  test("on a day that is already set up: one line, nothing touched", async () => {
    const root = tempRoot();
    await aoc(root, ["new", "4"]);
    writeFileSync(join(root, "days/04/solution.ts"), "// my work\n");

    const { exitCode, output, requests } = await aoc(root, ["new", "4"], {
      AOC_SESSION: GOOD_SESSION,
    });
    // The input and puzzle text were never downloaded, so it says how to.
    expect(output).toBe(
      `Day 4 (${PAST_YEAR}) is already set up in days/04. Start solving: bun aoc 4 -w\n` +
        "Its input or puzzle text is still missing: bun aoc fetch 4\n",
    );
    expect(readFileSync(join(root, "days/04/solution.ts"), "utf8")).toBe(
      "// my work\n",
    );
    expect(requests).toEqual([]);
    expect(exitCode).toBe(0);

    // With both in place there is nothing left to point at.
    writeFileSync(join(root, "days/04/input.txt"), "1\n");
    writeFileSync(join(root, "days/04/puzzle.md"), "## Day 4\n");
    const again = await aoc(root, ["new", "4"]);
    expect(again.output).toBe(
      `Day 4 (${PAST_YEAR}) is already set up in days/04. Start solving: bun aoc 4 -w\n`,
    );
  });

  test("with a session: downloads both files and points step 1 at puzzle.md", async () => {
    const root = tempRoot();
    const { exitCode, output, requests } = await aoc(root, ["new", "1"], {
      AOC_SESSION: GOOD_SESSION,
    });

    expect(requests).toHaveLength(2);
    expect(readFileSync(join(root, "days/01/input.txt"), "utf8")).toBe(
      "3\n4\n",
    );
    expect(output).toContain("days/01/input.txt downloaded (2 lines)");
    expect(output).toContain("  1. Read the puzzle: days/01/puzzle.md (or ");
    expect(output).not.toContain("Paste your input");
    expect(output).toContain("  4. Start solving: bun aoc 1 -w");
    expect(exitCode).toBe(0);
  });

  test("with a session the site turns away: exits 1, and step 1 still has puzzle.md", async () => {
    const root = tempRoot();
    const { exitCode, output } = await aoc(root, ["new", "1"], {
      AOC_SESSION: "stale-session-token",
    });

    expect(output).toContain("  + days/01/solution.ts");
    expect(output).toContain(
      "days/01/input.txt not downloaded: the site did not accept your session cookie",
    );
    // The public page still arrived, so the file is there to read.
    expect(existsSync(join(root, "days/01/puzzle.md"))).toBe(true);
    expect(output).toContain("  1. Read the puzzle: days/01/puzzle.md (or ");
    expect(output).toContain("  4. Something could not be downloaded");
    expect(output).not.toContain("stale-session-token");
    expect(exitCode).toBe(1);
  });
});

describe("bun aoc fetch", () => {
  test("without a session: saves the puzzle text, explains the input, exits 0", async () => {
    const root = tempRoot({ 1: PASSING_DAY });
    const { exitCode, output, requests } = await aoc(root, ["fetch", "1"]);

    expect(requests).toEqual([
      `REQUEST https://adventofcode.com/${PAST_YEAR}/day/1 (no cookie)`,
    ]);
    expect(readFileSync(join(root, "days/01/puzzle.md"), "utf8")).toContain(
      "## Day 1: Toy Puzzle",
    );
    expect(output).toContain(
      "days/01/input.txt not downloaded: AOC_SESSION is not set",
    );
    expect(output).toContain("paste its contents into days/01/input.txt");
    expect(output).toContain(
      "days/01/puzzle.md written (part 1 only: the part 2 text needs AOC_SESSION)",
    );
    expect(exitCode).toBe(0);
  });

  test("with a session the site turns away: exits 1 without printing it", async () => {
    const root = tempRoot({ 1: PASSING_DAY });
    const { exitCode, output } = await aoc(root, ["fetch", "1"], {
      AOC_SESSION: "stale-session-token",
    });

    expect(output).toContain("the site did not accept your session cookie");
    expect(output).not.toContain("stale-session-token");
    expect(exitCode).toBe(1);
  });

  test("a session with a stray space in the middle is never sent or shown", async () => {
    const root = tempRoot({ 1: PASSING_DAY });
    const { exitCode, output, stderr, requests } = await aoc(
      root,
      ["fetch", "1"],
      { AOC_SESSION: "  session=first-half second-half  " },
    );

    expect(requests).toEqual([]);
    expect(output).toContain(
      "AOC_SESSION contains characters that cannot be sent",
    );
    expect(output + stderr).not.toContain("first-half");
    expect(output + stderr).not.toContain("second-half");
    expect(exitCode).toBe(1);
  });

  test("a pasted session= prefix and spaces around the value are forgiven", async () => {
    const root = tempRoot({ 1: PASSING_DAY });
    const { exitCode, output, requests } = await aoc(root, ["fetch", "1"], {
      AOC_SESSION: `  session=${GOOD_SESSION}  `,
    });

    expect(requests).toHaveLength(2);
    expect(output).toContain("days/01/input.txt downloaded (2 lines)");
    expect(exitCode).toBe(0);
  });
});

/**
 * Locked days need a puzzle that is not out yet, and AOC_YEAR cannot name a
 * future event. So these use day 25 of the current year, and have nothing to
 * test in the last week of December, once it has unlocked.
 */
describe("a day that has not unlocked", () => {
  const thisYear = dateInNewYork(new Date()).year;
  const everythingIsOut = isUnlocked(thisYear, 25, new Date());
  const env = { AOC_YEAR: String(thisYear) };

  test.skipIf(everythingIsOut)(
    "fetch makes no request and exits 1, with or without a session",
    async () => {
      const root = tempRoot({ 25: PASSING_DAY });
      for (const session of ["", GOOD_SESSION]) {
        const { exitCode, output, requests } = await aoc(
          root,
          ["fetch", "25"],
          {
            ...env,
            AOC_SESSION: session,
          },
        );

        expect(requests).toEqual([]);
        expect(output).toContain("Day 25 unlocks in ");
        expect(output).toContain(
          "Nothing was requested from adventofcode.com.",
        );
        expect(existsSync(join(root, "days/25/puzzle.md"))).toBe(false);
        expect(exitCode).toBe(1);
      }
    },
  );

  test.skipIf(everythingIsOut)(
    "new still creates the folder, says when it unlocks, and exits 0",
    async () => {
      for (const session of ["", GOOD_SESSION]) {
        const root = tempRoot();
        const { exitCode, output, requests } = await aoc(root, ["new", "25"], {
          ...env,
          AOC_SESSION: session,
        });

        expect(requests).toEqual([]);
        expect(existsSync(join(root, "days/25/solution.ts"))).toBe(true);
        expect(output).toContain("Day 25 unlocks in ");
        expect(output).toContain(
          "  4. When it unlocks, download your input and the puzzle text: bun aoc fetch 25",
        );
        expect(output).not.toContain("Paste your input");
        expect(exitCode).toBe(0);
      }
    },
  );
});
