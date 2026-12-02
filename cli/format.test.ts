import { describe, expect, test } from "bun:test";
import {
  describeError,
  type FormatOptions,
  formatDuration,
  formatResult,
  numberNote,
  painter,
  relativisePaths,
  shouldUseColor,
  trimStack,
} from "./format.ts";

const plain: FormatOptions = {
  paint: painter(false),
  root: "/repo",
  fileWidth: 11,
};

describe("shouldUseColor", () => {
  test("only for a terminal", () => {
    expect(shouldUseColor({ isTTY: true }, {})).toBe(true);
    expect(shouldUseColor({ isTTY: false }, {})).toBe(false);
    expect(shouldUseColor({}, {})).toBe(false);
  });

  test("never when NO_COLOR is set", () => {
    expect(shouldUseColor({ isTTY: true }, { NO_COLOR: "1" })).toBe(false);
    expect(shouldUseColor({ isTTY: true }, { NO_COLOR: "" })).toBe(true);
  });
});

describe("painter", () => {
  test("adds escape codes only when enabled", () => {
    expect(painter(false).red("x")).toBe("x");
    expect(painter(true).red("x")).toBe("\x1b[31mx\x1b[39m");
  });
});

describe("formatDuration", () => {
  test("scales the unit to the size", () => {
    expect(formatDuration(0.0421)).toBe("42µs");
    expect(formatDuration(3.456)).toBe("3.46ms");
    expect(formatDuration(42.42)).toBe("42.4ms");
    expect(formatDuration(250.4)).toBe("250ms");
    expect(formatDuration(1234)).toBe("1.23s");
    expect(formatDuration(75_000)).toBe("1m 15s");
  });
});

describe("describeError", () => {
  test("names the error type", () => {
    expect(describeError(new TypeError("nope"))).toBe("TypeError: nope");
    expect(describeError(new Error(""))).toBe("Error");
  });

  test("copes with thrown values that are not errors", () => {
    expect(describeError("oops")).toBe('threw "oops"');
    expect(describeError(42)).toBe("threw 42");
    expect(describeError(undefined)).toBe("threw undefined");
  });
});

describe("trimStack", () => {
  function errorWithStack(frames: string[]): Error {
    const error = new Error("boom");
    error.stack = ["Error: boom", ...frames.map((f) => `    at ${f}`)].join(
      "\n",
    );
    return error;
  }

  test("keeps only frames in days/ and lib/, with relative paths", () => {
    const error = errorWithStack([
      "walk (/repo/days/03/solution.ts:12:5)",
      "helper (/repo/lib/input.ts:40:3)",
      "runCase (/repo/cli/run.ts:80:20)",
      "processTicksAndRejections (native:7:39)",
    ]);
    expect(trimStack(error, "/repo")).toEqual([
      "at walk (days/03/solution.ts:12:5)",
      "at helper (lib/input.ts:40:3)",
    ]);
  });

  test("collapses a frame repeated by recursion", () => {
    const repeated = Array.from(
      { length: 50 },
      () => "walk (/repo/days/03/solution.ts:12:5)",
    );
    const error = errorWithStack([
      ...repeated,
      "part1 (/repo/days/03/solution.ts:4:10)",
    ]);
    expect(trimStack(error, "/repo")).toEqual([
      "at walk (days/03/solution.ts:12:5)  (x50)",
      "at part1 (days/03/solution.ts:4:10)",
    ]);
  });

  test("caps the number of frames", () => {
    const frames = Array.from(
      { length: 9 },
      (_, i) => `f${i} (/repo/days/03/solution.ts:${i + 1}:1)`,
    );
    const shown = trimStack(errorWithStack(frames), "/repo");
    expect(shown).toHaveLength(7);
    expect(shown[6]).toBe("... 3 more");
  });

  test("returns nothing for a thrown value without a stack", () => {
    expect(trimStack("oops", "/repo")).toEqual([]);
  });
});

describe("relativisePaths", () => {
  test("strips the root from paths", () => {
    expect(relativisePaths("at /repo/days/01/solution.ts:1:2", "/repo")).toBe(
      "at days/01/solution.ts:1:2",
    );
  });
});

describe("numberNote", () => {
  test("says nothing about answers JavaScript holds exactly", () => {
    for (const answer of [0, 42, -7, Number.MAX_SAFE_INTEGER, 10n ** 30n]) {
      expect(numberNote(answer)).toBeUndefined();
    }
    expect(numberNote("9007199254740993")).toBeUndefined();
    expect(numberNote(undefined)).toBeUndefined();
  });

  test("flags a number past 2^53 and points at BigInt", () => {
    expect(numberNote(Number.MAX_SAFE_INTEGER + 1)).toBe(
      "past 2^53, precision is lost; use BigInt",
    );
    expect(numberNote(-(2 ** 60))).toContain("BigInt");
  });

  test("flags NaN, Infinity and fractions, each in its own words", () => {
    expect(numberNote(Number.NaN)).toBe("NaN is not a number");
    expect(numberNote(Number.POSITIVE_INFINITY)).toBe("not a finite number");
    expect(numberNote(Number.NEGATIVE_INFINITY)).toBe("not a finite number");
    expect(numberNote(2.5)).toBe("not a whole number");
  });
});

describe("formatResult", () => {
  test("pass", () => {
    expect(
      formatResult("example.txt", { kind: "pass", answer: 42, ms: 0.5 }, plain),
    ).toBe("  ✔ example.txt  42  (500µs)");
  });

  test("fail shows actual and expected", () => {
    expect(
      formatResult(
        "example.txt",
        { kind: "fail", answer: 41, expected: 42, ms: 2 },
        plain,
      ),
    ).toBe("  ✖ example.txt  41  expected 42  (2.00ms)");
  });

  test("an unsafe number gets a note after the time, whatever the verdict", () => {
    const big = 2 ** 53 + 2;
    const note = "past 2^53, precision is lost; use BigInt";
    expect(
      formatResult(
        "input.txt",
        { kind: "unchecked", answer: big, ms: 2 },
        plain,
      ),
    ).toBe(`  ? input.txt    9007199254740994  (2.00ms)  ${note}`);
    expect(
      formatResult("input.txt", { kind: "pass", answer: big, ms: 2 }, plain),
    ).toEndWith(`(2.00ms)  ${note}`);
    expect(
      formatResult(
        "example.txt",
        { kind: "fail", answer: 0.1 + 0.2, expected: 1, ms: 2 },
        plain,
      ),
    ).toEndWith("expected 1  (2.00ms)  not a whole number");
    expect(
      formatResult(
        "example.txt",
        { kind: "unchecked", answer: Number.NaN, ms: 2 },
        plain,
      ),
    ).toBe("  ? example.txt  NaN  (2.00ms)  NaN is not a number");
  });

  test("the note is dimmed, and safe answers have none", () => {
    const colour: FormatOptions = { ...plain, paint: painter(true) };
    expect(
      formatResult(
        "input.txt",
        { kind: "unchecked", answer: 2 ** 60, ms: 2 },
        colour,
      ),
    ).toEndWith("\x1b[2mpast 2^53, precision is lost; use BigInt\x1b[22m");
    expect(
      formatResult(
        "input.txt",
        { kind: "pass", answer: 2n ** 60n, ms: 2 },
        plain,
      ),
    ).toBe("  ✔ input.txt    1152921504606846976  (2.00ms)");
  });

  test("a mismatch that is only whitespace shows both values quoted", () => {
    expect(
      formatResult(
        "example.txt",
        { kind: "fail", answer: "42 ", expected: "42", ms: 2 },
        plain,
      ),
    ).toBe(
      '  ✖ example.txt  "42 "  expected "42"  (differs only in whitespace)  (2.00ms)',
    );
    expect(
      formatResult(
        "example.txt",
        { kind: "fail", answer: "abc", expected: " abc", ms: 2 },
        plain,
      ),
    ).toBe(
      '  ✖ example.txt  "abc"  expected " abc"  (differs only in whitespace)  (2.00ms)',
    );
    // A number against a padded string is the same trap.
    expect(
      formatResult(
        "example.txt",
        { kind: "fail", answer: 42, expected: "42\n", ms: 2 },
        plain,
      ),
    ).toBe(
      [
        "  ✖ example.txt  (differs only in whitespace)  (2.00ms)",
        '      got:      "42"',
        '      expected: "42\\n"',
      ].join("\n"),
    );
  });

  test("outer whitespace is quoted even when more than whitespace differs", () => {
    expect(
      formatResult(
        "example.txt",
        { kind: "fail", answer: "41 ", expected: "42", ms: 2 },
        plain,
      ),
    ).toBe('  ✖ example.txt  "41 "  expected "42"  (2.00ms)');
  });

  test("a multi-line mismatch that is only whitespace is quoted too", () => {
    expect(
      formatResult(
        "example.txt",
        { kind: "fail", answer: "#.\n.#\n", expected: "#.\n.#", ms: 1 },
        plain,
      ),
    ).toBe(
      [
        "  ✖ example.txt  (differs only in whitespace)  (1.00ms)",
        '      got:      "#.\\n.#\\n"',
        '      expected: "#.\\n.#"',
      ].join("\n"),
    );
  });

  test("unchecked pads short file names so answers line up", () => {
    expect(
      formatResult(
        "input.txt",
        { kind: "unchecked", answer: 7n, ms: 2 },
        plain,
      ),
    ).toBe("  ? input.txt    7  (2.00ms)");
  });

  test("todo", () => {
    expect(formatResult("input.txt", { kind: "todo" }, plain)).toBe(
      "  - input.txt    not implemented",
    );
  });

  test("skipped shows the reason", () => {
    expect(
      formatResult(
        "input.txt",
        { kind: "skipped", reason: "fix the example first (-i to run anyway)" },
        plain,
      ),
    ).toBe("  ○ input.txt    fix the example first (-i to run anyway)");
  });

  test("threw shows the message and the trimmed stack", () => {
    const error = new RangeError("too deep");
    error.stack = [
      "RangeError: too deep",
      "    at walk (/repo/days/03/solution.ts:12:5)",
      "    at runCase (/repo/cli/run.ts:80:20)",
    ].join("\n");
    expect(
      formatResult("example.txt", { kind: "threw", error, ms: 1 }, plain),
    ).toBe(
      [
        "  ! example.txt  RangeError: too deep  (1.00ms)",
        "      at walk (days/03/solution.ts:12:5)",
      ].join("\n"),
    );
  });

  test("a multi-line answer goes on its own lines", () => {
    expect(
      formatResult(
        "example.txt",
        { kind: "unchecked", answer: "#.#\n.#.", ms: 1 },
        plain,
      ),
    ).toBe(["  ? example.txt  (1.00ms)", "      #.#", "      .#."].join("\n"));
  });

  test("a multi-line mismatch shows both blocks", () => {
    expect(
      formatResult(
        "example.txt",
        { kind: "fail", answer: "ab\ncd", expected: "ab\nce", ms: 1 },
        plain,
      ),
    ).toBe(
      [
        "  ✖ example.txt  (1.00ms)",
        "      got:",
        "      ab",
        "      cd",
        "      expected:",
        "      ab",
        "      ce",
      ].join("\n"),
    );
  });

  test("every kind of result has its own mark", () => {
    const marks = [
      formatResult("f", { kind: "pass", answer: 1, ms: 1 }, plain),
      formatResult("f", { kind: "fail", answer: 1, expected: 2, ms: 1 }, plain),
      formatResult("f", { kind: "unchecked", answer: 1, ms: 1 }, plain),
      formatResult("f", { kind: "todo" }, plain),
      formatResult("f", { kind: "threw", error: "x", ms: 1 }, plain),
      formatResult("f", { kind: "skipped", reason: "r" }, plain),
    ].map((line) => line.trimStart()[0]);
    expect(new Set(marks).size).toBe(6);
  });
});
