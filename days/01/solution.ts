// Advent of Code 2026, day 1
// https://adventofcode.com/2026/day/1
//
//   bun aoc 1       run the examples, then input.txt
//   bun aoc 1 -w    run again every time you save

import type { Answer, Case } from "@lib/aoc.ts";
import { ints } from "@lib/input";

export const cases: Case[] = [
  // Expected answers for the example, copied from the puzzle text.
  { file: "example.txt", part1: 186276, part2: 193050 },
  // Once the site accepts an answer, record it here to guard later refactors.
  { file: "input.txt", part1: 281965740, part2: 143638748},
];

type FrequencyMap = Map<number, number>;

function countFrequencies(data: number[]): FrequencyMap {
  const counts: FrequencyMap = new Map();
  // loop over input array, transform into object where keys are the numbers and the values are the count
  for (const n of data) {
    counts.set(n, (counts.get(n) ?? 0) + 1)
  }
  return counts;
}

function getTopNCounts(counts: FrequencyMap, n = 3): [value: number, count: number][] {
  return [...counts.entries()]
    .sort(([, a], [, b]) => b - a)
    .slice(0, n)
}

function getBottomNCounts(counts: FrequencyMap, n = 3): [value: number, count: number][] {
  return [...counts.entries()]
    .sort(([, a], [, b]) => a - b)
    .slice(0, n)
}


export function part1(input: string): Answer {
  // get the input as an arry of ints
  const nums = ints(input);
  // transform into a map where keys are ints and values are the count of occurences
  const frequencies = countFrequencies(nums);
  // get a list of tuples of the top 3 counts
  const sorted = getTopNCounts(frequencies, 3);
  // multiply the top three values
  const product = sorted.reduce((cum, [value]) => cum * value, 1)
  // return the product
  return product;
}

export function part2(input: string): Answer {
  // get the input as an arry of ints
  const nums = ints(input);
  // transform into a map where keys are ints and values are the count of occurences
  const frequencies = countFrequencies(nums);
  // get a list of tuples of the top 3 counts
  const sorted = getBottomNCounts(frequencies, 3);
  // multiply the top three values
  const product = sorted.reduce((cum, [value]) => cum * value, 1)
  // return the product
  return product;
}
