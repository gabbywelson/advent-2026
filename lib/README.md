# lib

Shared code for every day, imported as `@lib/...`:

```ts
import { ints, lines } from "@lib/input.ts";
```

| File       | What it is                                                             |
| ---------- | ---------------------------------------------------------------------- |
| `input.ts` | Parsing helpers: puzzle text in, plain strings / numbers / arrays out. |
| `aoc.ts`   | The `Answer` and `Case` types a `solution.ts` shares with the runner.  |

## The boundary

This folder starts out with **parsing only**. The point of this repo is to
practise data structures and algorithms, so nothing here does the interesting
part for you: no grid class with neighbours or flood fill, no BFS / DFS /
Dijkstra, no queue / heap / union-find, no gcd / lcm, no memoize, no
permutations / combinations, no transpose / rotate, no direction tables.

Those get written by hand, in a day's `solution.ts`, when a puzzle calls for
them. Once you have written one yourself and want it again, promote **your own**
code into a new file here (with a test next to it).

## input.ts at a glance

| Helper                    | Gives you                                                  |
| ------------------------- | ---------------------------------------------------------- |
| `lines(text)`             | `string[]`, one per line                                   |
| `blocks(text)`            | `string[]`, one per blank-line-separated section           |
| `ints(text)`              | `number[]`, every integer found (handles negatives)        |
| `digits(text)`            | `number[]`, every digit character on its own               |
| `words(text)`             | `string[]`, split on whitespace                            |
| `chars(text)`             | `string[]`, one per character                              |
| `splitOn(text, sep)`      | `string[]`, split on a separator (default `,`) and trimmed |
| `intRows(text)`           | `number[][]`, the integers of each line                    |
| `grid(text)`              | `string[][]`, a grid of characters                         |
| `gridOf(text, map)`       | `T[][]`, a grid with each character mapped                 |
| `digitGrid(text)`         | `number[][]`, a grid of single digits                      |
| `normaliseNewlines(text)` | `string`, CRLF turned into LF and trailing newlines gone   |

Each one has a doc comment with examples in `input.ts`, and its edge cases
(CRLF, trailing newlines, blank lines, ragged whitespace) are pinned down in
`input.test.ts`.

### Line endings

`bun aoc` already hands `part1` and `part2` text with LF line endings and no
newline at the end. The helpers do the same clean-up themselves
(`normaliseNewlines`), so they behave the same on text from anywhere else:

- `lines`, `blocks`, `chars`, `splitOn`, `intRows` and the three grid helpers
  turn CRLF into LF and drop trailing newlines before doing anything else. So
  `chars("ab\n")` is `["a", "b"]`, and `splitOn("1\n2\n", "\n")` has no empty
  piece at the end.
- `ints`, `digits` and `words` skip over whitespace of every kind, so line
  endings never reach their results.

Only newlines are touched. Spaces and tabs stay where they are, because a grid
can depend on them.
