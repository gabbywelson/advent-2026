import { afterEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_USER_AGENT,
  describeProblem,
  type FetchOptions,
  fetchDay,
  type HttpGet,
} from "./fetch.ts";
import { painter } from "./format.ts";

const SESSION = "secret-session-token";
const AFTER_UNLOCK = new Date("2026-12-03T12:00:00Z");
const BEFORE_UNLOCK = new Date("2026-12-03T04:00:00Z");

/** A synthetic puzzle page in the site's structure. */
const PAGE = `<html><body><main>
<article class="day-desc"><h2>--- Day 3: Stacking Crates ---</h2><p>Stack the <em>crates</em>.</p></article>
</main></body></html>`;

const SOLVED_PAGE = PAGE.replace(
  "</main>",
  `<p>Your puzzle answer was <code>99</code>.</p>
<article class="day-desc"><h2 id="part2">--- Part Two ---</h2><p>Now unstack them.</p></article>
</main>`,
);

type Request = { url: string; headers: Record<string, string> };
type Reply = { status: number; body: string };

/** A fake site: answers from a table of URL endings and records every request. */
function fakeSite(replies: Record<string, Reply>) {
  const requests: Request[] = [];
  const http: HttpGet = async (url, init) => {
    requests.push({ url, headers: init.headers });
    const key = Object.keys(replies).find((ending) => url.endsWith(ending));
    const reply =
      key === undefined ? { status: 404, body: "404" } : replies[key];
    return {
      status: reply.status,
      text: async () => reply.body,
    };
  };
  return { http, requests };
}

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

/** A throwaway repo root with an empty days/03, plus options pointing at it. */
function setup(http: HttpGet, overrides: Partial<FetchOptions> = {}) {
  const root = mkdtempSync(join(tmpdir(), "aoc-fetch-"));
  roots.push(root);
  const dir = join(root, "days", "03");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "input.txt"), "");

  const output: string[] = [];
  const options: FetchOptions = {
    root,
    year: 2026,
    day: 3,
    force: false,
    session: SESSION,
    userAgent: DEFAULT_USER_AGENT,
    now: AFTER_UNLOCK,
    http,
    paint: painter(false),
    write: (text) => output.push(text),
    ...overrides,
  };
  return {
    options,
    output,
    inputPath: join(dir, "input.txt"),
    puzzlePath: join(dir, "puzzle.md"),
  };
}

describe("describeProblem", () => {
  test("a normal response is not a problem", () => {
    expect(describeProblem(200, "1 2 3\n")).toBeUndefined();
  });

  test("recognises the site's error responses", () => {
    expect(
      describeProblem(
        400,
        "Puzzle inputs differ by user.  Please log in to get your puzzle input.",
      ),
    ).toContain("session cookie");
    expect(
      describeProblem(
        404,
        "Please don't repeatedly request this endpoint before it unlocks! The calendar countdown is synchronized with the server time.",
      ),
    ).toContain("not unlocked yet");
    expect(describeProblem(404, "404 Not Found")).toContain("404");
    expect(describeProblem(500, "Internal Server Error")).toContain("500");
    expect(describeProblem(503, "")).toContain("HTTP 503");
  });

  test("checks the body even when the status looks fine", () => {
    expect(describeProblem(200, "Please log in to continue")).toContain(
      "session cookie",
    );
  });
});

describe("DEFAULT_USER_AGENT", () => {
  test("names the tool and nothing personal", () => {
    expect(DEFAULT_USER_AGENT).toContain("aoc-runner");
    expect(DEFAULT_USER_AGENT).not.toMatch(/@|https?:|github/i);
  });
});

describe("fetchDay", () => {
  test("downloads the input and the puzzle text", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 200, body: "5 6\n7\n" },
      "/day/3": { status: 200, body: PAGE },
    });
    const { options, output, inputPath, puzzlePath } = setup(site.http);

    expect(await fetchDay(options)).toBe("done");
    expect(readFileSync(inputPath, "utf8")).toBe("5 6\n7\n");
    expect(readFileSync(puzzlePath, "utf8")).toContain(
      "## Day 3: Stacking Crates",
    );
    expect(readFileSync(puzzlePath, "utf8")).toStartWith(
      "Source: https://adventofcode.com/2026/day/3\n",
    );
    expect(site.requests.map((request) => request.url)).toEqual([
      "https://adventofcode.com/2026/day/3/input",
      "https://adventofcode.com/2026/day/3",
    ]);
    expect(output.join("\n")).toContain("part 1; run fetch again");
  });

  test("sends the session cookie and the User-Agent, and never prints the token", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 200, body: "1\n" },
      "/day/3": { status: 200, body: PAGE },
    });
    const { options, output } = setup(site.http, { userAgent: "my-agent" });
    await fetchDay(options);

    for (const request of site.requests) {
      expect(request.headers.Cookie).toBe(`session=${SESSION}`);
      expect(request.headers["User-Agent"]).toBe("my-agent");
    }
    expect(output.join("\n")).not.toContain(SESSION);
  });

  test("makes no request before the puzzle unlocks", async () => {
    const site = fakeSite({});
    const { options, output, puzzlePath } = setup(site.http, {
      now: BEFORE_UNLOCK,
    });

    expect(await fetchDay(options)).toBe("locked");
    expect(site.requests).toEqual([]);
    expect(existsSync(puzzlePath)).toBe(false);
    expect(output.join("\n")).toContain("unlocks in 1h 00m");
  });

  test("never downloads an input that is already there", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 200, body: "new\n" },
      "/day/3": { status: 200, body: PAGE },
    });
    const { options, inputPath } = setup(site.http);
    writeFileSync(inputPath, "mine\n");

    expect(await fetchDay(options)).toBe("done");
    expect(readFileSync(inputPath, "utf8")).toBe("mine\n");
    expect(site.requests.map((request) => request.url)).toEqual([
      "https://adventofcode.com/2026/day/3",
    ]);
  });

  test("without a session: explains, still fetches the public puzzle text", async () => {
    const site = fakeSite({ "/day/3": { status: 200, body: PAGE } });
    const { options, output, inputPath, puzzlePath } = setup(site.http, {
      session: undefined,
    });

    expect(await fetchDay(options)).toBe("incomplete");
    expect(readFileSync(inputPath, "utf8")).toBe("");
    expect(existsSync(puzzlePath)).toBe(true);
    expect(site.requests).toHaveLength(1);
    expect(site.requests[0].headers.Cookie).toBeUndefined();

    const text = output.join("\n");
    expect(text).toContain("AOC_SESSION is not set");
    expect(text).toContain("https://adventofcode.com/2026/day/3/input");
    expect(text).toContain(".env");
  });

  test("an error response is reported and never written to input.txt", async () => {
    const site = fakeSite({
      "/day/3/input": {
        status: 400,
        body: "Puzzle inputs differ by user.  Please log in to get your puzzle input.",
      },
      "/day/3": { status: 200, body: PAGE },
    });
    const { options, output, inputPath } = setup(site.http);

    expect(await fetchDay(options)).toBe("incomplete");
    expect(readFileSync(inputPath, "utf8")).toBe("");
    expect(output.join("\n")).toContain("session cookie");
  });

  test("server errors and network failures are reported, not thrown", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 500, body: "Internal Server Error" },
    });
    const first = setup(site.http);
    expect(await fetchDay(first.options)).toBe("incomplete");
    expect(readFileSync(first.inputPath, "utf8")).toBe("");
    expect(existsSync(first.puzzlePath)).toBe(false);

    const offline: HttpGet = async () => {
      throw new Error("getaddrinfo ENOTFOUND");
    };
    const second = setup(offline);
    expect(await fetchDay(second.options)).toBe("incomplete");
    expect(second.output.join("\n")).toContain("could not reach the site");
  });

  test("a page without puzzle text does not overwrite puzzle.md", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 200, body: "1\n" },
      "/day/3": {
        status: 200,
        body: "<html><main><p>Nothing here.</p></main></html>",
      },
    });
    const { options, output, puzzlePath } = setup(site.http);

    expect(await fetchDay(options)).toBe("incomplete");
    expect(existsSync(puzzlePath)).toBe(false);
    expect(output.join("\n")).toContain("no puzzle text found");
  });

  test("puzzle.md is refreshed at most once a minute, unless forced", async () => {
    const site = fakeSite({ "/day/3": { status: 200, body: SOLVED_PAGE } });
    const { options, output, inputPath, puzzlePath } = setup(site.http);
    writeFileSync(inputPath, "mine\n");
    writeFileSync(puzzlePath, "old");

    // Fetched 10 seconds ago: left alone.
    const tenSecondsAgo = new Date(AFTER_UNLOCK.getTime() - 10_000);
    utimesSync(puzzlePath, tenSecondsAgo, tenSecondsAgo);
    expect(await fetchDay(options)).toBe("done");
    expect(site.requests).toHaveLength(0);
    expect(readFileSync(puzzlePath, "utf8")).toBe("old");
    expect(output.join("\n")).toContain("--force");

    // --force refreshes anyway.
    expect(await fetchDay({ ...options, force: true })).toBe("done");
    expect(site.requests).toHaveLength(1);
    expect(readFileSync(puzzlePath, "utf8")).toContain("## Part Two");

    // Fetched two minutes ago: refreshed without --force.
    writeFileSync(puzzlePath, "old");
    const twoMinutesAgo = new Date(AFTER_UNLOCK.getTime() - 120_000);
    utimesSync(puzzlePath, twoMinutesAgo, twoMinutesAgo);
    expect(await fetchDay(options)).toBe("done");
    expect(site.requests).toHaveLength(2);
    expect(output.join("\n")).toContain("parts 1 and 2");
  });
});
