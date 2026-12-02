/**
 * Input parsing helpers: puzzle text in, plain strings / numbers / arrays out.
 *
 * Parsing only. Nothing here solves anything (see lib/README.md).
 *
 * Line endings: `lines`, `blocks`, `chars`, `splitOn`, `intRows` and the grid
 * helpers all start with `normaliseNewlines`, so Windows line endings (CRLF)
 * and the trailing newline that puzzle files end with never reach you.
 * `ints`, `digits` and `words` skip over whitespace of every kind, so they do
 * not need to.
 */

/**
 * CRLF (and a lone CR) -> LF, and drop the newline(s) at the very end.
 * Everything else stays, including spaces at the end of the last line.
 *
 * `bun aoc` does this to every file before a solution sees it, and the
 * helpers below do it again so they also work on text from anywhere else.
 *
 * @example
 * normaliseNewlines("ab\r\ncd\r\n\r\n")   // "ab\ncd"
 * normaliseNewlines(" ab \n")              // " ab "
 */
export function normaliseNewlines(input: string): string {
  const text = input.replace(/\r\n?/g, "\n");
  // Walk back from the end by hand. A pattern such as /\n+$/ re-scans every
  // run of newlines in the text, which gets slow on large inputs.
  let end = text.length;
  while (end > 0 && text[end - 1] === "\n") end--;
  return text.slice(0, end);
}

/**
 * Split text into lines.
 *
 * Blank lines in the middle are kept (they usually mean something); the
 * trailing newline is not turned into an empty last line. Lines are not
 * trimmed, because leading spaces can matter.
 *
 * @example
 * lines("ab\ncd\n")    // ["ab", "cd"]
 * lines("ab\n\ncd")    // ["ab", "", "cd"]
 * lines("")            // []
 */
export function lines(input: string): string[] {
  const text = normaliseNewlines(input);
  return text === "" ? [] : text.split("\n");
}

/**
 * Split text into sections separated by one or more blank lines.
 *
 * Each section comes back as a single string that may span several lines;
 * pass it to `lines`, `ints`, `grid`, ... to go further. Lines containing
 * only spaces or tabs count as blank.
 *
 * @example
 * blocks("a\nb\n\nc\n")          // ["a\nb", "c"]
 * blocks("1 2\n\n\n3 4").map(ints) // [[1, 2], [3, 4]]
 */
export function blocks(input: string): string[] {
  const result: string[] = [];
  let current: string[] = [];
  const finishBlock = () => {
    if (current.length > 0) result.push(current.join("\n"));
    current = [];
  };
  for (const line of lines(input)) {
    if (/^[ \t]*$/.test(line)) finishBlock();
    else current.push(line);
  }
  finishBlock();
  return result;
}

/**
 * Every integer in a string, in order, ignoring everything in between.
 *
 * A "-" makes the number negative unless it comes directly after a digit, so
 * ranges such as "3-5" read as two positive numbers.
 *
 * Values are JavaScript numbers: beyond `Number.MAX_SAFE_INTEGER` (about 9
 * quadrillion) they lose precision, and you will want `BigInt` instead.
 *
 * @example
 * ints("move 3 from 12 to 7")   // [3, 12, 7]
 * ints("x=-4, y=10")            // [-4, 10]
 * ints("3-5,8-11")              // [3, 5, 8, 11]
 */
export function ints(input: string): number[] {
  return (input.match(/(?:(?<!\d)-)?\d+/g) ?? []).map(Number);
}

/**
 * Every digit character in a string as its own number.
 *
 * @example
 * digits("a1b23")   // [1, 2, 3]
 * digits("9041")    // [9, 0, 4, 1]
 */
export function digits(input: string): number[] {
  return (input.match(/\d/g) ?? []).map(Number);
}

/**
 * Split on any run of whitespace (spaces, tabs, newlines), dropping empties.
 *
 * @example
 * words("  red   green\tblue\n")   // ["red", "green", "blue"]
 */
export function words(input: string): string[] {
  return input.split(/\s+/).filter((word) => word !== "");
}

/**
 * The characters of a string, one per element.
 *
 * Splits by Unicode code point, so an emoji stays in one piece. The trailing
 * newline is dropped, but a newline in the middle is a character like any
 * other: use `grid` for multi-line text.
 *
 * @example
 * chars("a#.\n")   // ["a", "#", "."]
 * chars("a\nb")    // ["a", "\n", "b"]
 */
export function chars(input: string): string[] {
  return Array.from(normaliseNewlines(input));
}

/**
 * Split on a separator (default ",") and trim every piece: CSV-style values.
 *
 * Empty pieces are kept, because position often matters ("a,,c" has three
 * fields). Text that is empty or all whitespace gives `[]`. The trailing
 * newline goes first, so splitting on "\n" does not end with an empty piece.
 *
 * @example
 * splitOn("a, b ,c\n")          // ["a", "b", "c"]
 * splitOn("left -> right", "->") // ["left", "right"]
 * splitOn("a,,c")               // ["a", "", "c"]
 * splitOn("1\n2\n", "\n")       // ["1", "2"]
 */
export function splitOn(
  input: string,
  separator: string | RegExp = ",",
): string[] {
  if (input.trim() === "") return [];
  return normaliseNewlines(input)
    .split(separator)
    .map((piece) => piece.trim());
}

/**
 * One array of integers per line: rows of numbers separated by spaces, commas
 * or anything else. Blank lines are skipped. Rows may differ in length.
 *
 * @example
 * intRows("1 2 3\n40,50\n")   // [[1, 2, 3], [40, 50]]
 */
export function intRows(input: string): number[][] {
  return lines(input)
    .filter((line) => line.trim() !== "")
    .map(ints);
}

/**
 * A grid of single characters: `grid(text)[row][col]`.
 *
 * Whitespace inside a row is kept. Rows are not padded, so check for ragged
 * rows yourself if an input might have them.
 *
 * @example
 * grid("#.\n.#\n")   // [["#", "."], [".", "#"]]
 */
export function grid(input: string): string[][] {
  return lines(input).map(chars);
}

/**
 * Like `grid`, but each character is passed through `map` first. `map` also
 * receives the row and column it came from.
 *
 * @example
 * gridOf("#.\n.#", (ch) => ch === "#")   // [[true, false], [false, true]]
 */
export function gridOf<T>(
  input: string,
  map: (char: string, row: number, col: number) => T,
): T[][] {
  return lines(input).map((line, row) =>
    chars(line).map((char, col) => map(char, row, col)),
  );
}

/**
 * A grid where every character is one digit, as numbers. Any character that
 * is not a digit becomes `NaN`.
 *
 * @example
 * digitGrid("12\n34\n")   // [[1, 2], [3, 4]]
 */
export function digitGrid(input: string): number[][] {
  return gridOf(input, (char) => (/\d/.test(char) ? Number(char) : Number.NaN));
}
