import { describe, expect, test } from "bun:test";
import type { Case } from "@lib/aoc.ts";
import {
  casesFor,
  expectedFor,
  isInputCase,
  judge,
  normaliseInput,
  validateCases,
} from "./cases.ts";

describe("normaliseInput", () => {
  test("turns CRLF into LF and drops trailing newlines", () => {
    expect(normaliseInput("a\r\nb\r\n\r\n")).toBe("a\nb");
    expect(normaliseInput("a\nb\n")).toBe("a\nb");
  });

  test("keeps every other kind of whitespace", () => {
    expect(normaliseInput("  a \n\n b\t\n")).toBe("  a \n\n b\t");
  });

  test("drops a byte-order mark", () => {
    expect(normaliseInput(`${String.fromCharCode(0xfeff)}abc\n`)).toBe("abc");
  });

  test("an empty or newline-only file is the empty string", () => {
    expect(normaliseInput("")).toBe("");
    expect(normaliseInput("\n\r\n")).toBe("");
  });
});

describe("validateCases", () => {
  test("accepts well-formed cases", () => {
    const cases: Case[] = [
      { file: "example.txt", part1: 1, part2: undefined },
      { file: "example2.txt", part2: "x", only: 2 },
      { file: "input.txt" },
    ];
    expect(validateCases(cases)).toEqual({ ok: true, cases });
  });

  test("explains a missing export", () => {
    const result = validateCases(undefined);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain("export a `cases` array");
  });

  test("a case file must be a plain .txt name in the day folder", () => {
    for (const file of [
      "example.md",
      "example",
      "notes.txt.bak",
      "../01/input.txt",
      "sub/example.txt",
      "sub\\example.txt",
      "/tmp/example.txt",
      ".txt/",
    ]) {
      const result = validateCases([{ file: "input.txt" }, { file }]);
      expect(result.ok).toBe(false);
      const message = result.ok ? "" : result.message;
      expect(message).toContain("cases[1].file must be a .txt file name");
      expect(message).toContain(JSON.stringify(file));
      // The reason, so the rule does not look arbitrary.
      expect(message).toContain("git-ignored");
      expect(message).toContain("puzzle text out of the repository");
    }
  });

  test("any .txt name without a folder is fine", () => {
    const cases: Case[] = [
      { file: "example.txt" },
      { file: "part 2 example.txt" },
      { file: "edge-case_3.txt" },
    ];
    expect(validateCases(cases).ok).toBe(true);
  });

  test("points at the entry that is wrong", () => {
    const messages = [
      validateCases(["example.txt"]),
      validateCases([{ file: "a.txt" }, { file: 3 }]),
      validateCases([{ file: "a.txt", only: 3 }]),
    ].map((result) => (result.ok ? "" : result.message));
    expect(messages[0]).toContain("cases[0]");
    expect(messages[1]).toContain("cases[1].file");
    expect(messages[2]).toContain("cases[0].only");
  });
});

describe("casesFor", () => {
  const example: Case = { file: "example.txt", part1: 1, part2: 2 };
  const example2: Case = { file: "example2.txt", part2: 3, only: 2 };
  const input: Case = { file: "input.txt" };

  test("isInputCase recognises only input.txt", () => {
    expect(isInputCase(input)).toBe(true);
    expect(isInputCase(example)).toBe(false);
  });

  test("respects `only`", () => {
    const cases = [example, example2, input];
    expect(casesFor(cases, 1, "all")).toEqual([example, input]);
    expect(casesFor(cases, 2, "all")).toEqual([example, example2, input]);
  });

  test("puts examples before input.txt whatever order they were written in", () => {
    expect(casesFor([input, example, example2], 2, "all")).toEqual([
      example,
      example2,
      input,
    ]);
  });

  test("modes select examples or the input", () => {
    const cases = [example, example2, input];
    expect(casesFor(cases, 2, "examples")).toEqual([example, example2]);
    expect(casesFor(cases, 2, "input")).toEqual([input]);
    expect(casesFor([example], 1, "input")).toEqual([]);
  });
});

describe("expectedFor", () => {
  test("picks the expected answer for the part", () => {
    const testCase: Case = { file: "example.txt", part1: 1 };
    expect(expectedFor(testCase, 1)).toBe(1);
    expect(expectedFor(testCase, 2)).toBeUndefined();
  });
});

describe("judge", () => {
  test("undefined means not implemented, whatever was expected", () => {
    expect(judge(undefined, 5)).toBe("todo");
    expect(judge(undefined, undefined)).toBe("todo");
  });

  test("an answer with nothing to compare against is unchecked", () => {
    expect(judge(5, undefined)).toBe("unchecked");
  });

  test("compares as strings", () => {
    expect(judge(5, 5)).toBe("pass");
    expect(judge(5, "5")).toBe("pass");
    expect(judge(5n, 5)).toBe("pass");
    expect(judge("abc", "abc")).toBe("pass");
    expect(judge(5, 6)).toBe("fail");
    expect(judge("abc", "ABC")).toBe("fail");
  });

  test("0 and the empty string are real answers", () => {
    expect(judge(0, 0)).toBe("pass");
    expect(judge(0, undefined)).toBe("unchecked");
    expect(judge("", "x")).toBe("fail");
  });
});
