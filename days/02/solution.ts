// Advent of Code 2026, day 2
// https://adventofcode.com/2026/day/2
//
//   bun aoc 2       run the examples, then input.txt
//   bun aoc 2 -w    run again every time you save

import type { Answer, Case } from "@lib/aoc.ts";
import { chars } from "@lib/input";

export const cases: Case[] = [
  // Expected answers for the example, copied from the puzzle text.
  { file: "example.txt", part1: 16, part2: 32 },
  // Once the site accepts an answer, record it here to guard later refactors.
  { file: "input.txt", part1: 3937, part2: 6397  },
];

// our order, defined as red, orange, yellow, green, blue, violet
const ORDER = ['r', 'o', 'y', 'g', 'b', 'v'] as const;
// just some TypeScript to say that a "Waypoint" type has to be one of those six string values
type Waypoint = (typeof ORDER)[number];
// quick utility function to check if a string is a Waypoint type, avoids type errors later
const isWaypoint = (s: string): s is Waypoint =>
  (ORDER as readonly string[]).includes(s);

// gets the number distance between a starting step and an ending step
function getDistanceForNextStep(startingStep: Waypoint, targetStep: Waypoint): number {
  const fullLoop: boolean = startingStep === targetStep;
  const start = ORDER.indexOf(startingStep);
  const end = ORDER.indexOf(targetStep);

  // uses modulo to "loop around" the order array of waypoints. If we've done a full loop, it's six
  return fullLoop ? 6 : ((end - start ) % 6 + 6) % 6;
}

function sortInstructionsForMaxDistance(instructions: Waypoint[]): Waypoint[] {
  return instructions.sort((a, b) => {
    if (a === b) return 0;
    if (a === 'r') return -1;
    if (b === 'r') return 1;
    return ORDER.indexOf(b) - ORDER.indexOf(a)
  });
}

export function part1(input: string): Answer {
  const instructions: Waypoint[] = chars(input).filter(isWaypoint);
  return instructions.reduce((cum, value, idx) => cum + getDistanceForNextStep(instructions[idx - 1] ?? 'r', value), 0);
}

export function part2(input: string): Answer {
  const instructions: Waypoint[] = chars(input).filter(isWaypoint);
  const sorted = sortInstructionsForMaxDistance(instructions)
  return instructions.reduce((cum, value, idx) => cum + getDistanceForNextStep(instructions[idx - 1] ?? 'r', value), 0); 
}
