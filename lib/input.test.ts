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
  splitOn,
  words,
} from "./input.ts";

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
