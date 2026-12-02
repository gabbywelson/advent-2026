import { describe, expect, test } from "bun:test";
import { HELP, parseArgs, parseDay, runArgs } from "./args.ts";

describe("parseDay", () => {
  test("accepts 1 to 25, with or without a leading zero", () => {
    expect(parseDay("1")).toBe(1);
    expect(parseDay("07")).toBe(7);
    expect(parseDay("25")).toBe(25);
  });

  test("rejects everything else", () => {
    for (const text of ["0", "26", "100", "-1", "1.5", "one", "", "day1"]) {
      expect(parseDay(text)).toBeUndefined();
    }
  });
});

describe("parseArgs: run", () => {
  test("no arguments runs the default day, both parts, all files", () => {
    expect(parseArgs([])).toEqual({
      kind: "run",
      day: undefined,
      part: undefined,
      mode: "all",
      watch: false,
    });
  });

  test("a number is the day", () => {
    expect(parseArgs(["3"])).toMatchObject({ kind: "run", day: 3 });
    expect(parseArgs(["03"])).toMatchObject({ kind: "run", day: 3 });
  });

  test("--part in all its spellings", () => {
    for (const argv of [["-p", "2"], ["-p2"], ["--part", "2"], ["--part=2"]]) {
      expect(parseArgs(argv)).toMatchObject({ kind: "run", part: 2 });
    }
  });

  test("--part needs 1 or 2", () => {
    expect(parseArgs(["-p", "3"]).kind).toBe("error");
    expect(parseArgs(["-p"]).kind).toBe("error");
    expect(parseArgs(["--part=x"]).kind).toBe("error");
  });

  test("--example and --input choose which files run", () => {
    expect(parseArgs(["-e"])).toMatchObject({ mode: "examples" });
    expect(parseArgs(["--example"])).toMatchObject({ mode: "examples" });
    expect(parseArgs(["-i"])).toMatchObject({ mode: "input" });
    expect(parseArgs(["--input"])).toMatchObject({ mode: "input" });
  });

  test("--example and --input together is an error", () => {
    expect(parseArgs(["-e", "-i"]).kind).toBe("error");
  });

  test("flags can come in any order and be bundled", () => {
    expect(parseArgs(["-w", "4", "-e"])).toEqual({
      kind: "run",
      day: 4,
      part: undefined,
      mode: "examples",
      watch: true,
    });
    expect(parseArgs(["4", "-ewp1"])).toEqual({
      kind: "run",
      day: 4,
      part: 1,
      mode: "examples",
      watch: true,
    });
  });

  test("rejects unknown options, bad days and extra arguments", () => {
    expect(parseArgs(["--nope"])).toEqual({
      kind: "error",
      message: 'Unknown option "--nope"',
    });
    expect(parseArgs(["-x"]).kind).toBe("error");
    expect(parseArgs(["26"]).kind).toBe("error");
    expect(parseArgs(["banana"]).kind).toBe("error");
    expect(parseArgs(["1", "2"]).kind).toBe("error");
    expect(parseArgs(["--force"]).kind).toBe("error");
  });
});

describe("parseArgs: new, fetch, help", () => {
  test("new, with and without a day", () => {
    expect(parseArgs(["new"])).toEqual({ kind: "new", day: undefined });
    expect(parseArgs(["new", "5"])).toEqual({ kind: "new", day: 5 });
  });

  test("new takes no options", () => {
    expect(parseArgs(["new", "5", "-w"]).kind).toBe("error");
    expect(parseArgs(["new", "nope"]).kind).toBe("error");
  });

  test("fetch, with and without a day and --force", () => {
    expect(parseArgs(["fetch"])).toEqual({
      kind: "fetch",
      day: undefined,
      force: false,
    });
    expect(parseArgs(["fetch", "5", "--force"])).toEqual({
      kind: "fetch",
      day: 5,
      force: true,
    });
    expect(parseArgs(["fetch", "-f"])).toMatchObject({ force: true });
  });

  test("fetch rejects run options", () => {
    expect(parseArgs(["fetch", "-p", "1"]).kind).toBe("error");
  });

  test("help in all its spellings", () => {
    for (const argv of [["help"], ["-h"], ["--help"], ["3", "--help"]]) {
      expect(parseArgs(argv)).toEqual({ kind: "help" });
    }
  });

  test("asking for help wins over anything else wrong with the line", () => {
    for (const argv of [
      ["--nope", "--help"],
      ["--help", "--nope"],
      ["-p", "9", "-h"],
      ["-xh"],
      ["banana", "1", "2", "-h"],
      ["new", "5", "-w", "--help"],
      ["help", "--nope"],
      ["3", "help"],
    ]) {
      expect(parseArgs(argv)).toEqual({ kind: "help" });
    }
  });

  test("a command that is not first says where it goes", () => {
    expect(parseArgs(["5", "new"])).toEqual({
      kind: "error",
      message: "put the command first: bun aoc new 5",
    });
    expect(parseArgs(["5", "fetch", "-f"])).toEqual({
      kind: "error",
      message: "put the command first: bun aoc fetch 5",
    });
    expect(parseArgs(["-w", "07", "new"])).toMatchObject({
      message: "put the command first: bun aoc new 07",
    });
  });

  test("an on/off flag given a value says so, instead of blaming the day", () => {
    expect(parseArgs(["--watch=false"])).toEqual({
      kind: "error",
      message: "--watch takes no value",
    });
    expect(parseArgs(["3", "--example=1"])).toMatchObject({
      message: "--example takes no value",
    });
    expect(parseArgs(["fetch", "--force=true"])).toMatchObject({
      message: "--force takes no value",
    });
    expect(parseArgs(["--input="])).toMatchObject({
      message: "--input takes no value",
    });
    // Not a flag at all: still an unknown option, shown as it was typed.
    expect(parseArgs(["--nope=1"])).toEqual({
      kind: "error",
      message: 'Unknown option "--nope=1"',
    });
  });
});

describe("HELP", () => {
  test("says what each command does without a day", () => {
    const day = HELP.slice(
      HELP.indexOf("\nDay\n"),
      HELP.indexOf("\nResult marks"),
    );
    expect(day).toMatch(/run, fetch\s+today's puzzle during December/);
    expect(day).toContain("otherwise the newest folder in days/");
    expect(day).toMatch(
      /new\s+today's puzzle during December, otherwise the day after/,
    );
  });

  test("says where to run it from, and why", () => {
    expect(HELP).toContain("from the repository root");
    expect(HELP).toContain(".env and bunfig.toml");
  });

  test("lists every option the parser accepts", () => {
    for (const flag of [
      "--part",
      "--example",
      "--input",
      "--watch",
      "--force",
    ]) {
      expect(HELP).toContain(flag);
    }
  });
});

describe("runArgs", () => {
  test("rebuilds the arguments for the watched process, without --watch", () => {
    expect(runArgs({ day: 3, mode: "all" })).toEqual(["3"]);
    expect(runArgs({ day: 3, part: 2, mode: "examples" })).toEqual([
      "3",
      "--part",
      "2",
      "--example",
    ]);
    expect(runArgs({ day: 12, mode: "input" })).toEqual(["12", "--input"]);
  });

  test("round-trips through parseArgs", () => {
    const args = runArgs({ day: 7, part: 1, mode: "input" });
    expect(parseArgs(args)).toEqual({
      kind: "run",
      day: 7,
      part: 1,
      mode: "input",
      watch: false,
    });
  });
});
