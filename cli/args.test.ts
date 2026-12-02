import { describe, expect, test } from "bun:test";
import { parseArgs, parseDay, runArgs } from "./args.ts";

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
