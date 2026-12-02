import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fillTemplate, scaffoldDay } from "./scaffold.ts";

const templateDir = join(import.meta.dir, "template");

const roots: string[] = [];
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "aoc-scaffold-"));
  roots.push(root);
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("fillTemplate", () => {
  test("replaces every placeholder", () => {
    expect(fillTemplate("day __DAY__ of __YEAR__, __DAY__!", 2026, 7)).toBe(
      "day 7 of 2026, 7!",
    );
  });
});

describe("scaffoldDay", () => {
  test("creates the day folder with a solution and two empty text files", () => {
    const root = tempRoot();
    const result = scaffoldDay({ root, templateDir, year: 2026, day: 4 });

    expect(result.dir).toBe(join(root, "days", "04"));
    expect(result.created).toEqual(["solution.ts", "example.txt", "input.txt"]);
    expect(result.kept).toEqual([]);
    expect(readFileSync(join(result.dir, "example.txt"), "utf8")).toBe("");
    expect(readFileSync(join(result.dir, "input.txt"), "utf8")).toBe("");
  });

  test("fills the day and year into the solution", () => {
    const root = tempRoot();
    const { dir } = scaffoldDay({ root, templateDir, year: 2026, day: 4 });
    const solution = readFileSync(join(dir, "solution.ts"), "utf8");

    expect(solution).toContain("https://adventofcode.com/2026/day/4");
    expect(solution).toContain("bun aoc 4 -w");
    expect(solution).not.toContain("__");
    expect(solution).toContain("export const cases: Case[]");
    expect(solution).toContain("export function part1(input: string): Answer");
    expect(solution).toContain("export function part2(input: string): Answer");
  });

  test("never overwrites existing files", () => {
    const root = tempRoot();
    const { dir } = scaffoldDay({ root, templateDir, year: 2026, day: 4 });
    writeFileSync(join(dir, "solution.ts"), "// my work");
    writeFileSync(join(dir, "input.txt"), "my input\n");

    const again = scaffoldDay({ root, templateDir, year: 2026, day: 4 });
    expect(again.created).toEqual([]);
    expect(again.kept).toEqual(["solution.ts", "example.txt", "input.txt"]);
    expect(readFileSync(join(dir, "solution.ts"), "utf8")).toBe("// my work");
    expect(readFileSync(join(dir, "input.txt"), "utf8")).toBe("my input\n");
  });

  test("fills in only what is missing", () => {
    const root = tempRoot();
    const { dir } = scaffoldDay({ root, templateDir, year: 2026, day: 4 });
    rmSync(join(dir, "example.txt"));

    const again = scaffoldDay({ root, templateDir, year: 2026, day: 4 });
    expect(again.created).toEqual(["example.txt"]);
    expect(again.kept).toEqual(["solution.ts", "input.txt"]);
  });
});

describe("the template", () => {
  test("is a blank page: both parts return undefined", async () => {
    const template = await import("./template/solution.ts");
    expect(template.part1("anything")).toBeUndefined();
    expect(template.part2("anything")).toBeUndefined();
    expect(template.cases.map((testCase) => testCase.file)).toEqual([
      "example.txt",
      "input.txt",
    ]);
  });
});
