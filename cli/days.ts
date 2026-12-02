/** Day folders, "which day is it", and when a puzzle unlocks. */

import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { MAX_DAY } from "./args.ts";

/** 3 -> "03" */
export function pad(day: number): string {
  return String(day).padStart(2, "0");
}

/** Absolute path of a day's folder: <root>/days/03 */
export function dayDir(root: string, day: number): string {
  return join(root, "days", pad(day));
}

/** The day numbers that have a folder in <root>/days, lowest first. */
export function listDays(root: string): number[] {
  const daysDir = join(root, "days");
  if (!existsSync(daysDir)) return [];
  return readdirSync(daysDir)
    .filter((name) => /^\d{2}$/.test(name))
    .filter((name) => statSync(join(daysDir, name)).isDirectory())
    .map(Number)
    .filter((day) => day >= 1 && day <= MAX_DAY)
    .sort((a, b) => a - b);
}

/** The calendar date in New York (where Advent of Code's clock lives) at `now`. */
export function dateInNewYork(now: Date): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** The first Advent of Code. */
export const FIRST_YEAR = 2015;

/**
 * AOC_YEAR as text -> the event year. It must be exactly four digits and an
 * event that has started: 2015 up to the current year in New York. Anything
 * else gives undefined.
 *
 * @example
 * parseYear("2026", new Date("2026-12-01T12:00:00Z"))   // 2026
 * parseYear("2027", new Date("2026-12-01T12:00:00Z"))   // undefined
 * parseYear("26", new Date("2026-12-01T12:00:00Z"))     // undefined
 */
export function parseYear(text: string, now: Date): number | undefined {
  if (!/^\d{4}$/.test(text)) return undefined;
  const year = Number(text);
  const inRange = year >= FIRST_YEAR && year <= dateInNewYork(now).year;
  return inRange ? year : undefined;
}

/** Today's puzzle day, if `now` falls on a puzzle day of the event `year`. */
export function puzzleDayToday(now: Date, year: number): number | undefined {
  const today = dateInNewYork(now);
  const isPuzzleDay =
    today.year === year && today.month === 12 && today.day <= MAX_DAY;
  return isPuzzleDay ? today.day : undefined;
}

/**
 * The day `bun aoc` and `bun aoc fetch` use when none is given: today's
 * puzzle if its folder exists, otherwise the highest-numbered folder.
 */
export function defaultDay(
  existing: number[],
  now: Date,
  year: number,
): number | undefined {
  const today = puzzleDayToday(now, year);
  if (today !== undefined && existing.includes(today)) return today;
  return existing.length > 0 ? Math.max(...existing) : undefined;
}

/**
 * The day `bun aoc new` uses when none is given: today's puzzle during the
 * event, otherwise the one after the highest-numbered folder.
 */
export function defaultNewDay(
  existing: number[],
  now: Date,
  year: number,
): number {
  const today = puzzleDayToday(now, year);
  if (today !== undefined) return today;
  const next = existing.length > 0 ? Math.max(...existing) + 1 : 1;
  return Math.min(next, MAX_DAY);
}

/** Puzzles unlock at midnight US Eastern (EST, UTC-5): 05:00 UTC on December `day`. */
export function unlockTime(year: number, day: number): Date {
  return new Date(Date.UTC(year, 11, day, 5, 0, 0));
}

export function isUnlocked(year: number, day: number, now: Date): boolean {
  return now.getTime() >= unlockTime(year, day).getTime();
}

/** A rough, friendly "how long until": "12 days", "3h 05m", "4m", "30s". */
export function formatWait(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
  return `${Math.floor(hours / 24)} days`;
}

/** https://adventofcode.com/2026/day/3 */
export function puzzleUrl(year: number, day: number): string {
  return `https://adventofcode.com/${year}/day/${day}`;
}
