import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  dateInNewYork,
  dayDir,
  defaultDay,
  defaultNewDay,
  formatWait,
  isUnlocked,
  listDays,
  pad,
  parseYear,
  puzzleDayToday,
  puzzleUrl,
  unlockTime,
} from "./days.ts";

const roots: string[] = [];
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "aoc-days-"));
  roots.push(root);
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("paths", () => {
  test("pad and dayDir zero-pad the day", () => {
    expect(pad(3)).toBe("03");
    expect(pad(12)).toBe("12");
    expect(dayDir("/repo", 3)).toBe(join("/repo", "days", "03"));
  });

  test("puzzleUrl does not pad the day", () => {
    expect(puzzleUrl(2026, 3)).toBe("https://adventofcode.com/2026/day/3");
  });
});

describe("parseYear", () => {
  const now = new Date("2026-12-01T12:00:00Z");

  test("accepts every event from 2015 to the current year", () => {
    expect(parseYear("2015", now)).toBe(2015);
    expect(parseYear("2020", now)).toBe(2020);
    expect(parseYear("2026", now)).toBe(2026);
  });

  test("rejects years before the first event and years still to come", () => {
    expect(parseYear("2014", now)).toBeUndefined();
    expect(parseYear("2027", now)).toBeUndefined();
    expect(parseYear("9999", now)).toBeUndefined();
  });

  test("must be exactly four digits", () => {
    for (const text of [
      "26",
      "02026",
      "20266",
      "2026.0",
      "2.026e3",
      "0x7ea",
      " 2026",
      "2026 ",
      "twenty",
      "",
    ]) {
      expect(parseYear(text, now)).toBeUndefined();
    }
  });

  test("the current year is New York's, not UTC's", () => {
    // 03:00 UTC on 1 January 2027 is still 31 December 2026 in New York.
    const newYearsEve = new Date("2027-01-01T03:00:00Z");
    expect(parseYear("2027", newYearsEve)).toBeUndefined();
    expect(parseYear("2026", newYearsEve)).toBe(2026);
    expect(parseYear("2027", new Date("2027-01-01T06:00:00Z"))).toBe(2027);
  });
});

describe("listDays", () => {
  test("is empty when there is no days folder", () => {
    expect(listDays(tempRoot())).toEqual([]);
  });

  test("returns two-digit folders in order and ignores everything else", () => {
    const root = tempRoot();
    for (const name of ["10", "02", "01", "notes", "3", "99"]) {
      mkdirSync(join(root, "days", name), { recursive: true });
    }
    writeFileSync(join(root, "days", ".gitkeep"), "");
    writeFileSync(join(root, "days", "04"), "a file, not a folder");
    expect(listDays(root)).toEqual([1, 2, 10]);
  });
});

describe("dateInNewYork", () => {
  test("is still the previous day until 05:00 UTC in winter", () => {
    expect(dateInNewYork(new Date("2026-12-03T04:59:59Z"))).toEqual({
      year: 2026,
      month: 12,
      day: 2,
    });
    expect(dateInNewYork(new Date("2026-12-03T05:00:00Z"))).toEqual({
      year: 2026,
      month: 12,
      day: 3,
    });
  });
});

describe("puzzleDayToday", () => {
  test("is the day of the month during the event", () => {
    expect(puzzleDayToday(new Date("2026-12-07T15:00:00Z"), 2026)).toBe(7);
  });

  test("is undefined outside December, in another year, or after day 25", () => {
    expect(
      puzzleDayToday(new Date("2026-11-30T15:00:00Z"), 2026),
    ).toBeUndefined();
    expect(
      puzzleDayToday(new Date("2027-12-07T15:00:00Z"), 2026),
    ).toBeUndefined();
    expect(
      puzzleDayToday(new Date("2026-12-26T15:00:00Z"), 2026),
    ).toBeUndefined();
  });
});

describe("defaultDay", () => {
  const dec7 = new Date("2026-12-07T15:00:00Z");
  const july = new Date("2026-07-01T15:00:00Z");

  test("is today's puzzle when its folder exists", () => {
    expect(defaultDay([1, 7, 9], dec7, 2026)).toBe(7);
  });

  test("falls back to the highest folder when today's is missing", () => {
    expect(defaultDay([1, 2, 5], dec7, 2026)).toBe(5);
  });

  test("is the highest folder outside the event", () => {
    expect(defaultDay([1, 2, 5], july, 2026)).toBe(5);
    expect(defaultDay([1, 7], dec7, 2025)).toBe(7);
  });

  test("is undefined when there are no folders", () => {
    expect(defaultDay([], dec7, 2026)).toBeUndefined();
  });
});

describe("defaultNewDay", () => {
  test("is today's puzzle during the event", () => {
    expect(defaultNewDay([1, 2], new Date("2026-12-07T15:00:00Z"), 2026)).toBe(
      7,
    );
  });

  test("is the next folder outside the event, starting at 1", () => {
    const july = new Date("2026-07-01T15:00:00Z");
    expect(defaultNewDay([], july, 2026)).toBe(1);
    expect(defaultNewDay([1, 2, 5], july, 2026)).toBe(6);
    expect(defaultNewDay([25], july, 2026)).toBe(25);
  });
});

describe("unlocking", () => {
  test("a puzzle unlocks at 05:00 UTC (midnight EST) on its day", () => {
    expect(unlockTime(2026, 3).toISOString()).toBe("2026-12-03T05:00:00.000Z");
  });

  test("isUnlocked flips exactly at the unlock time", () => {
    expect(isUnlocked(2026, 3, new Date("2026-12-03T04:59:59Z"))).toBe(false);
    expect(isUnlocked(2026, 3, new Date("2026-12-03T05:00:00Z"))).toBe(true);
    expect(isUnlocked(2026, 3, new Date("2027-01-15T00:00:00Z"))).toBe(true);
  });
});

describe("formatWait", () => {
  test("picks a sensible unit", () => {
    expect(formatWait(30_000)).toBe("30s");
    expect(formatWait(4 * 60_000)).toBe("4m");
    expect(formatWait(3 * 3_600_000 + 5 * 60_000)).toBe("3h 05m");
    expect(formatWait(12 * 86_400_000)).toBe("12 days");
  });
});
