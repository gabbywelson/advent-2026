/**
 * The contract between a day's `solution.ts` and the runner (`bun aoc`).
 * Types only: nothing in this file runs.
 */

/**
 * What `part1` / `part2` may return. Returning `undefined` means
 * "not implemented yet". Answers are compared as strings, so `42` and `"42"`
 * are the same answer.
 */
export type Answer = number | bigint | string | undefined;

/**
 * One file to run a solution against, with the answers you expect from it.
 *
 * @example
 * export const cases: Case[] = [
 *   { file: "example.txt", part1: 42, part2: undefined },
 *   { file: "example2.txt", part2: 7, only: 2 }, // part 2 has its own example
 *   { file: "input.txt" },
 * ];
 */
export type Case = {
  /** File name inside the day folder, for example "example.txt". */
  file: string;
  /** Expected answer for part 1. Leave out (or `undefined`) when unknown. */
  part1?: Answer;
  /** Expected answer for part 2. Leave out (or `undefined`) when unknown. */
  part2?: Answer;
  /** Run this case for one part only. */
  only?: 1 | 2;
};
