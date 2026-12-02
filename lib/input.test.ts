import { describe, expect, test } from "bun:test";
import {
  blocks,
  chars,
  digitGrid,
  digits,
  grid,
  gridOf,
  intRows,
  ints,
  lines,
  normaliseNewlines,
  splitOn,
  words,
} from "./input.ts";

describe("normaliseNewlines", () => {
  test("turns CRLF and lone CR into LF", () => {
    expect(normaliseNewlines("a\r\nb\rc")).toBe("a\nb\nc");
  });

  test("drops every newline at the end, and nothing else", () => {
    expect(normaliseNewlines("a\nb\n")).toBe("a\nb");
    expect(normaliseNewlines("a\r\n\r\n\n")).toBe("a");
    expect(normaliseNewlines(" a \n\n b\t \n")).toBe(" a \n\n b\t ");
    expect(normaliseNewlines("\n\na")).toBe("\n\na");
  });

  test("empty and newline-only text become the empty string", () => {
    expect(normaliseNewlines("")).toBe("");
    expect(normaliseNewlines("\n\r\n\r")).toBe("");
  });

  test("stays fast when the text is mostly newlines", () => {
    // A /\n+$/ pattern takes seconds on this: it re-scans each run of
    // newlines from every position inside it.
    const text = `${"\n".repeat(200_000)}x`;
    const start = performance.now();
    expect(normaliseNewlines(text)).toBe(text);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("lines", () => {
  test("splits on newlines and ignores the trailing one", () => {
    expect(lines("ab\ncd\n")).toEqual(["ab", "cd"]);
    expect(lines("ab\ncd")).toEqual(["ab", "cd"]);
  });

  test("handles CRLF and several trailing newlines", () => {
    expect(lines("ab\r\ncd\r\n\r\n")).toEqual(["ab", "cd"]);
  });

  test("keeps blank lines in the middle and at the start", () => {
    expect(lines("ab\n\ncd")).toEqual(["ab", "", "cd"]);
    expect(lines("\nab")).toEqual(["", "ab"]);
  });

  test("does not trim the lines themselves", () => {
    expect(lines("  ab  \n\tcd")).toEqual(["  ab  ", "\tcd"]);
  });

  test("empty input has no lines", () => {
    expect(lines("")).toEqual([]);
    expect(lines("\n\n")).toEqual([]);
  });
});

describe("blocks", () => {
  test("splits on blank lines", () => {
    expect(blocks("a\nb\n\nc\n")).toEqual(["a\nb", "c"]);
  });

  test("treats several blank lines, and whitespace-only lines, as one gap", () => {
    expect(blocks("a\n\n\n\nb")).toEqual(["a", "b"]);
    expect(blocks("a\n  \t\nb")).toEqual(["a", "b"]);
  });

  test("handles CRLF", () => {
    expect(blocks("a\r\nb\r\n\r\nc\r\n")).toEqual(["a\nb", "c"]);
  });

  test("ignores blank lines before and after", () => {
    expect(blocks("\n\na\n\nb\n\n\n")).toEqual(["a", "b"]);
  });

  test("ignores whitespace-only lines before and after", () => {
    expect(blocks("  \n\t\na\n\nb\n  \n")).toEqual(["a", "b"]);
    expect(blocks("a\n\nb\n \n\t\n")).toEqual(["a", "b"]);
    expect(blocks("a\n  ")).toEqual(["a"]);
  });

  test("keeps spaces at the end of a block's last line", () => {
    expect(blocks("a \n\nb  \n")).toEqual(["a ", "b  "]);
  });

  test("keeps indentation inside a block", () => {
    expect(blocks("  #\n ##\n\nx")).toEqual(["  #\n ##", "x"]);
  });

  test("empty input has no blocks", () => {
    expect(blocks("")).toEqual([]);
    expect(blocks(" \n\n")).toEqual([]);
  });

  test("a single block comes back whole", () => {
    expect(blocks("a\nb")).toEqual(["a\nb"]);
  });
});

describe("ints", () => {
  test("finds integers among other text", () => {
    expect(ints("move 3 from 12 to 7")).toEqual([3, 12, 7]);
  });

  test("reads a leading minus as a sign", () => {
    expect(ints("x=-4, y=10")).toEqual([-4, 10]);
    expect(ints("-1 -2")).toEqual([-1, -2]);
  });

  test("reads a minus between digits as a separator", () => {
    expect(ints("3-5,8-11")).toEqual([3, 5, 8, 11]);
  });

  test("works across lines and ragged whitespace", () => {
    expect(ints(" 1\t2\r\n  3 \n")).toEqual([1, 2, 3]);
  });

  test("returns an empty array when there are none", () => {
    expect(ints("no numbers")).toEqual([]);
    expect(ints("")).toEqual([]);
  });
});

describe("digits", () => {
  test("returns each digit separately", () => {
    expect(digits("a1b23")).toEqual([1, 2, 3]);
    expect(digits("9041\n")).toEqual([9, 0, 4, 1]);
  });

  test("returns an empty array when there are none", () => {
    expect(digits("abc")).toEqual([]);
  });
});

describe("words", () => {
  test("splits on any whitespace and drops empties", () => {
    expect(words("  red   green\tblue\r\n")).toEqual(["red", "green", "blue"]);
  });

  test("empty input has no words", () => {
    expect(words("")).toEqual([]);
    expect(words(" \n ")).toEqual([]);
  });
});

describe("chars", () => {
  test("returns one element per character", () => {
    expect(chars("a#.")).toEqual(["a", "#", "."]);
    expect(chars("")).toEqual([]);
  });

  test("keeps spaces and does not split emoji", () => {
    expect(chars("a b")).toEqual(["a", " ", "b"]);
    expect(chars("a🎄")).toEqual(["a", "🎄"]);
  });

  test("drops the trailing newline, like the other helpers", () => {
    expect(chars("ab\n")).toEqual(["a", "b"]);
    expect(chars("ab\r\n\r\n")).toEqual(["a", "b"]);
  });

  test("a newline in the middle is a character, and CRLF is one newline", () => {
    expect(chars("a\r\nb")).toEqual(["a", "\n", "b"]);
  });
});

describe("splitOn", () => {
  test("splits on commas by default and trims each piece", () => {
    expect(splitOn("a, b ,c\n")).toEqual(["a", "b", "c"]);
    expect(splitOn("a,b\r\n")).toEqual(["a", "b"]);
  });

  test("accepts another separator or a pattern", () => {
    expect(splitOn("left -> right", "->")).toEqual(["left", "right"]);
    expect(splitOn("a | b ; c", /[|;]/)).toEqual(["a", "b", "c"]);
  });

  test("keeps empty fields", () => {
    expect(splitOn("a,,c")).toEqual(["a", "", "c"]);
    expect(splitOn("a,")).toEqual(["a", ""]);
  });

  test("empty input has no pieces", () => {
    expect(splitOn("")).toEqual([]);
    expect(splitOn(" \n")).toEqual([]);
  });

  test("splitting on newlines does not end with an empty piece", () => {
    expect(splitOn("1\n2\n", "\n")).toEqual(["1", "2"]);
    expect(splitOn("1\r\n2\r\n\r\n", "\n")).toEqual(["1", "2"]);
    expect(splitOn("a: 1\r\nb: 2\r\n", /\n/)).toEqual(["a: 1", "b: 2"]);
  });

  test("an empty last field survives the trailing newline", () => {
    expect(splitOn("a,b,\n")).toEqual(["a", "b", ""]);
  });
});

describe("intRows", () => {
  test("reads one row of numbers per line", () => {
    expect(intRows("1 2 3\n40,50\n")).toEqual([
      [1, 2, 3],
      [40, 50],
    ]);
  });

  test("copes with CRLF, ragged whitespace and blank lines", () => {
    expect(intRows("  1   2\r\n\r\n\t-3\r\n\r\n")).toEqual([[1, 2], [-3]]);
  });

  test("empty input has no rows", () => {
    expect(intRows("")).toEqual([]);
  });
});

describe("grid", () => {
  test("returns rows of characters", () => {
    expect(grid("#.\n.#\n")).toEqual([
      ["#", "."],
      [".", "#"],
    ]);
  });

  test("handles CRLF without leaving carriage returns in the last column", () => {
    expect(grid("ab\r\ncd\r\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  test("keeps whitespace cells and ragged rows as they are", () => {
    expect(grid(" a\nbcd")).toEqual([
      [" ", "a"],
      ["b", "c", "d"],
    ]);
  });

  test("empty input is an empty grid", () => {
    expect(grid("")).toEqual([]);
  });
});

describe("gridOf", () => {
  test("maps every cell", () => {
    expect(gridOf("#.\n.#", (char) => char === "#")).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  test("passes the row and column to the mapper", () => {
    expect(
      gridOf("ab\ncd\n", (char, row, col) => `${char}${row}${col}`),
    ).toEqual([
      ["a00", "b01"],
      ["c10", "d11"],
    ]);
  });
});

describe("digitGrid", () => {
  test("returns rows of single-digit numbers", () => {
    expect(digitGrid("12\r\n34\r\n")).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  test("turns anything that is not a digit into NaN", () => {
    expect(digitGrid("1. ")).toEqual([[1, Number.NaN, Number.NaN]]);
  });
});
