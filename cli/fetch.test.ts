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
  cleanSession,
  DEFAULT_USER_AGENT,
  describeProblem,
  type FetchOptions,
  fetchDay,
  type HttpGet,
  isSendableSession,
  PUZZLE_REFRESH_MS,
  TIMEOUT_MS,
} from "./fetch.ts";
import { painter } from "./format.ts";
import { puzzleToMarkdown } from "./html.ts";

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

type Request = {
  url: string;
  headers: Record<string, string>;
  signal: AbortSignal;
  redirect: string;
};
type Reply = { status: number; body: string };

/** A fake site: answers from a table of URL endings and records every request. */
function fakeSite(replies: Record<string, Reply>) {
  const requests: Request[] = [];
  const http: HttpGet = async (url, init) => {
    requests.push({ url, ...init });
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
    expect(describeProblem(200, "1 2 3\n", "input")).toBeUndefined();
    expect(describeProblem(200, PAGE, "puzzle")).toBeUndefined();
  });

  test("recognises the site's error responses", () => {
    expect(
      describeProblem(
        400,
        "Puzzle inputs differ by user.  Please log in to get your puzzle input.",
        "input",
      ),
    ).toContain("session cookie");
    expect(
      describeProblem(
        404,
        "Please don't repeatedly request this endpoint before it unlocks! The calendar countdown is synchronized with the server time.",
        "input",
      ),
    ).toContain("not unlocked yet");
    expect(describeProblem(404, "404 Not Found", "puzzle")).toContain("404");
    expect(describeProblem(500, "Internal Server Error", "input")).toContain(
      "500",
    );
    expect(describeProblem(503, "", "puzzle")).toContain("HTTP 503");
  });

  test("a redirect is an unexpected response, never followed", () => {
    expect(describeProblem(302, "", "input")).toContain("HTTP 302");
    expect(describeProblem(301, "", "puzzle")).toContain("HTTP 301");
  });

  test("checks the body of an input even when the status looks fine", () => {
    expect(
      describeProblem(200, "Please log in to continue", "input"),
    ).toContain("session cookie");
    expect(
      describeProblem(200, "Puzzle inputs differ by user.", "input"),
    ).toContain("session cookie");
  });

  test("a puzzle page that arrived is trusted, whatever its story says", () => {
    for (const prose of [
      "<p>The sign reads: Please log in at the front desk.</p>",
      "<p>Puzzle inputs differ by user, the elf explains.</p>",
      "<p>Please don't repeatedly request this endpoint, says the reindeer.</p>",
    ]) {
      expect(describeProblem(200, prose, "puzzle")).toBeUndefined();
    }
  });

  test("the same phrases on a failed puzzle request are still the site talking", () => {
    expect(describeProblem(403, "Please log in", "puzzle")).toContain(
      "session cookie",
    );
    expect(
      describeProblem(
        404,
        "Please don't repeatedly request this endpoint before it unlocks!",
        "puzzle",
      ),
    ).toContain("not unlocked yet");
  });
});

describe("cleanSession", () => {
  test("trims the value and drops a pasted session= prefix", () => {
    expect(cleanSession("abc123")).toBe("abc123");
    expect(cleanSession("  abc123\n")).toBe("abc123");
    expect(cleanSession("session=abc123")).toBe("abc123");
    expect(cleanSession(" session= abc123 ")).toBe("abc123");
  });

  test("unset and blank both mean no session", () => {
    expect(cleanSession(undefined)).toBeUndefined();
    expect(cleanSession("")).toBeUndefined();
    expect(cleanSession("   ")).toBeUndefined();
    expect(cleanSession("session=")).toBeUndefined();
  });
});

describe("isSendableSession", () => {
  test("accepts printable ASCII without spaces", () => {
    expect(isSendableSession("53616c7465645f5f")).toBe(true);
    expect(isSendableSession("aB3-_.~%2F")).toBe(true);
  });

  test("rejects whitespace, control characters and anything not ASCII", () => {
    for (const session of [
      "ab cd",
      "ab\ncd",
      "ab\tcd",
      "ab\u0000cd",
      "tökén",
      "ab​cd",
      "🎄",
    ]) {
      expect(isSendableSession(session)).toBe(false);
    }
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
    expect(output.join("\n")).toContain(
      "days/03/input.txt downloaded (2 lines)",
    );
  });

  test("sends the session cookie and the User-Agent, and never prints the token", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 200, body: "1\n" },
      "/day/3": { status: 200, body: PAGE },
    });
    const { options, output } = setup(site.http, { userAgent: "my-agent" });
    await fetchDay(options);

    expect(site.requests).toHaveLength(2);
    for (const request of site.requests) {
      expect(request.headers.Cookie).toBe(`session=${SESSION}`);
      expect(request.headers["User-Agent"]).toBe("my-agent");
    }
    expect(output.join("\n")).not.toContain(SESSION);
  });

  test("every request refuses redirects and carries a live timeout", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 200, body: "1\n" },
      "/day/3": { status: 200, body: PAGE },
    });
    const { options } = setup(site.http);
    await fetchDay(options);

    expect(site.requests).toHaveLength(2);
    for (const request of site.requests) {
      expect(request.redirect).toBe("manual");
      expect(request.signal).toBeInstanceOf(AbortSignal);
      expect(request.signal.aborted).toBe(false);
    }
    expect(TIMEOUT_MS).toBeGreaterThanOrEqual(5_000);
    expect(TIMEOUT_MS).toBeLessThanOrEqual(60_000);
  });

  test("a request that never answers is given up on, and costs one timeout, not two", async () => {
    const requests: string[] = [];
    // Answers only by failing when the caller's signal gives up on it.
    const hanging: HttpGet = (url, init) => {
      requests.push(url);
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(init.signal.reason));
      });
    };
    const { options, output, inputPath, puzzlePath } = setup(hanging, {
      timeoutMs: 20,
    });

    expect(await fetchDay(options)).toBe("failed");
    expect(requests).toEqual(["https://adventofcode.com/2026/day/3/input"]);
    expect(readFileSync(inputPath, "utf8")).toBe("");
    expect(existsSync(puzzlePath)).toBe(false);

    const text = output.join("\n");
    expect(text).toContain(
      "days/03/input.txt not downloaded: could not reach the site",
    );
    expect(text).toContain(
      "days/03/puzzle.md skipped: the site could not be reached",
    );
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

  test("an input.txt holding only whitespace counts as missing", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 200, body: "real\n" },
      "/day/3": { status: 200, body: PAGE },
    });
    const { options, inputPath } = setup(site.http);
    writeFileSync(inputPath, " \n\n");

    expect(await fetchDay(options)).toBe("done");
    expect(readFileSync(inputPath, "utf8")).toBe("real\n");
  });

  test("without a session: explains, still fetches the public puzzle text, and is not a failure", async () => {
    const site = fakeSite({ "/day/3": { status: 200, body: PAGE } });
    const { options, output, inputPath, puzzlePath } = setup(site.http, {
      session: undefined,
    });

    expect(await fetchDay(options)).toBe("no-session");
    expect(readFileSync(inputPath, "utf8")).toBe("");
    expect(existsSync(puzzlePath)).toBe(true);
    expect(site.requests).toHaveLength(1);
    expect(site.requests[0].headers.Cookie).toBeUndefined();

    const text = output.join("\n");
    expect(text).toContain("AOC_SESSION is not set");
    expect(text).toContain("https://adventofcode.com/2026/day/3/input");
    expect(text).toContain(".env");
    // Why there is only one part: not "solve part 1 first".
    expect(text).toContain(
      "days/03/puzzle.md written (part 1 only: the part 2 text needs AOC_SESSION)",
    );
    expect(text).not.toContain("once part 1 is solved");
    expect(text).not.toContain("expired");
  });

  test("without a session, a failed puzzle request is still a failure", async () => {
    const site = fakeSite({ "/day/3": { status: 503, body: "" } });
    const { options } = setup(site.http, { session: undefined });
    expect(await fetchDay(options)).toBe("failed");
  });

  test("with a session and part 1 only: says to come back, and what it means if that does not help", async () => {
    const site = fakeSite({ "/day/3": { status: 200, body: PAGE } });
    const { options, output, inputPath } = setup(site.http);
    // The input is already here, so nothing has shown the session still works.
    writeFileSync(inputPath, "mine\n");

    expect(await fetchDay(options)).toBe("done");
    const text = output.join("\n");
    expect(text).toContain("days/03/puzzle.md written (part 1)");
    expect(text).toContain("`bun aoc fetch 3` again once part 1 is solved");
    expect(text).toContain("AOC_SESSION has probably expired");
    expect(text).not.toContain("needs AOC_SESSION");
  });

  test("a session the site has just accepted is not called expired", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 200, body: "1\n" },
      "/day/3": { status: 200, body: PAGE },
    });
    const { options, output } = setup(site.http);

    expect(await fetchDay(options)).toBe("done");
    const text = output.join("\n");
    expect(text).toContain("days/03/input.txt downloaded");
    expect(text).toContain("days/03/puzzle.md written (part 1)");
    expect(text).toContain("`bun aoc fetch 3` again once part 1 is solved");
    expect(text).not.toContain("expired");
  });

  test("both parts: nothing more to explain", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 200, body: "1\n" },
      "/day/3": { status: 200, body: SOLVED_PAGE },
    });
    const { options, output } = setup(site.http);

    expect(await fetchDay(options)).toBe("done");
    const text = output.join("\n");
    expect(text).toContain("days/03/puzzle.md written (parts 1 and 2)");
    expect(text).not.toContain("expired");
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

    expect(await fetchDay(options)).toBe("failed");
    expect(readFileSync(inputPath, "utf8")).toBe("");
    expect(output.join("\n")).toContain("session cookie");
    // The site did answer, so the puzzle text is still worth asking for.
    expect(site.requests).toHaveLength(2);
  });

  test("a redirect is reported, not followed, and nothing is saved", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 302, body: "" },
      "/day/3": { status: 301, body: PAGE },
    });
    const { options, output, inputPath, puzzlePath } = setup(site.http);

    expect(await fetchDay(options)).toBe("failed");
    expect(readFileSync(inputPath, "utf8")).toBe("");
    expect(existsSync(puzzlePath)).toBe(false);
    const text = output.join("\n");
    expect(text).toContain(
      "input.txt not downloaded: unexpected response from the site (HTTP 302)",
    );
    expect(text).toContain(
      "puzzle.md not downloaded: unexpected response from the site (HTTP 301)",
    );
  });

  test("an empty or whitespace-only input is never saved", async () => {
    for (const body of ["", "\n\n", "  \n"]) {
      const site = fakeSite({
        "/day/3/input": { status: 200, body },
        "/day/3": { status: 200, body: PAGE },
      });
      const { options, output, inputPath } = setup(site.http);

      expect(await fetchDay(options)).toBe("failed");
      expect(readFileSync(inputPath, "utf8")).toBe("");
      expect(output.join("\n")).toContain(
        "days/03/input.txt not downloaded: the site sent an empty input",
      );
    }
  });

  test("an input that is really a web page is never saved", async () => {
    for (const body of [
      "<!DOCTYPE html><html><body>Sign in</body></html>",
      "\n  <html><head></head></html>\n",
    ]) {
      const site = fakeSite({
        "/day/3/input": { status: 200, body },
        "/day/3": { status: 200, body: PAGE },
      });
      const { options, output, inputPath } = setup(site.http);

      expect(await fetchDay(options)).toBe("failed");
      expect(readFileSync(inputPath, "utf8")).toBe("");
      expect(output.join("\n")).toContain("a web page instead of your input");
    }
  });

  test("server errors are reported, not thrown", async () => {
    const site = fakeSite({
      "/day/3/input": { status: 500, body: "Internal Server Error" },
    });
    const { options, inputPath, puzzlePath } = setup(site.http);
    expect(await fetchDay(options)).toBe("failed");
    expect(readFileSync(inputPath, "utf8")).toBe("");
    expect(existsSync(puzzlePath)).toBe(false);
  });

  test("when the site cannot be reached, the puzzle request is skipped", async () => {
    const urls: string[] = [];
    const offline: HttpGet = async (url) => {
      urls.push(url);
      throw new Error("getaddrinfo ENOTFOUND");
    };
    const { options, output } = setup(offline);

    expect(await fetchDay(options)).toBe("failed");
    expect(urls).toEqual(["https://adventofcode.com/2026/day/3/input"]);
    const text = output.join("\n");
    expect(text).toContain("could not reach the site (getaddrinfo ENOTFOUND)");
    expect(text).toContain(
      "days/03/puzzle.md skipped: the site could not be reached",
    );
  });

  test("an unreachable site with the input already here: one request, reported", async () => {
    const urls: string[] = [];
    const offline: HttpGet = async (url) => {
      urls.push(url);
      throw new Error("connect ECONNREFUSED");
    };
    const { options, output, inputPath } = setup(offline);
    writeFileSync(inputPath, "mine\n");

    expect(await fetchDay(options)).toBe("failed");
    expect(urls).toEqual(["https://adventofcode.com/2026/day/3"]);
    expect(output.join("\n")).toContain(
      "days/03/puzzle.md not downloaded: could not reach the site",
    );
  });

  test("a session that cannot be sent is caught before any request, without echoing it", async () => {
    for (const session of ["abc def", "abc\ndef", "tökén-value", "abc​def"]) {
      const site = fakeSite({
        "/day/3/input": { status: 200, body: "1\n" },
        "/day/3": { status: 200, body: PAGE },
      });
      const { options, output, inputPath, puzzlePath } = setup(site.http, {
        session,
      });

      expect(await fetchDay(options)).toBe("failed");
      expect(site.requests).toEqual([]);
      expect(readFileSync(inputPath, "utf8")).toBe("");
      expect(existsSync(puzzlePath)).toBe(false);

      const text = output.join("\n");
      expect(text).toContain(
        "AOC_SESSION contains characters that cannot be sent",
      );
      expect(text).toContain("Copy the cookie value again");
      expect(text).not.toContain(session);
      expect(text).not.toContain("tök");
      expect(text).not.toContain("def");
    }
  });

  test("the token is blanked out of any error message that quotes it", async () => {
    // What the HTTP layer really does when a header is refused.
    const leaky: HttpGet = async (_url, init) => {
      throw new TypeError(
        `Header 'Cookie' has invalid value: '${init.headers.Cookie}'`,
      );
    };
    const { options, output, inputPath } = setup(leaky);
    expect(await fetchDay(options)).toBe("failed");
    // Same again for the puzzle request, which runs when the input is here.
    writeFileSync(inputPath, "mine\n");
    expect(await fetchDay(options)).toBe("failed");

    const text = output.join("\n");
    expect(text).not.toContain(SESSION);
    expect(text).toContain("has invalid value: 'session=[AOC_SESSION hidden]'");
    expect(text.match(/\[AOC_SESSION hidden\]/g)).toHaveLength(2);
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

    expect(await fetchDay(options)).toBe("failed");
    expect(existsSync(puzzlePath)).toBe(false);
    expect(output.join("\n")).toContain("no puzzle text found");
  });

  test("a puzzle whose story mentions logging in is saved like any other", async () => {
    const page = PAGE.replace(
      "</article>",
      "<p>The sign says: Please log in. Puzzle inputs differ by user.</p></article>",
    );
    const site = fakeSite({
      "/day/3/input": { status: 200, body: "1\n" },
      "/day/3": { status: 200, body: page },
    });
    const { options, puzzlePath } = setup(site.http);

    expect(await fetchDay(options)).toBe("done");
    expect(readFileSync(puzzlePath, "utf8")).toContain(
      "The sign says: Please log in.",
    );
  });

  test("a page that cannot be converted is reported, not thrown", async () => {
    // Nested deeply enough to overflow the stack of the recursive renderer.
    const page = `<article class="day-desc">${"<div>".repeat(200_000)}deep</article>`;
    expect(() => puzzleToMarkdown(page, "https://example.com/")).toThrow();

    const site = fakeSite({
      "/day/3/input": { status: 200, body: "1\n" },
      "/day/3": { status: 200, body: page },
    });
    const { options, output, puzzlePath } = setup(site.http);
    writeFileSync(puzzlePath, "old copy");
    const longAgo = new Date(AFTER_UNLOCK.getTime() - 3_600_000);
    utimesSync(puzzlePath, longAgo, longAgo);

    expect(await fetchDay(options)).toBe("failed");
    expect(readFileSync(puzzlePath, "utf8")).toBe("old copy");
    expect(output.join("\n")).toContain(
      "days/03/puzzle.md not written: could not convert the page",
    );
  });

  describe("a puzzle.md that already has part 2", () => {
    const BOTH_PARTS =
      "Source: x\n\n## Day 3: Stacking Crates\n\nStack.\n\n## Part Two\n\nUnstack.\n";

    /** A day whose puzzle.md has both parts and is old enough to refresh. */
    function setupWithBothParts(
      page: string,
      overrides: Partial<FetchOptions> = {},
    ) {
      const site = fakeSite({ "/day/3": { status: 200, body: page } });
      const day = setup(site.http, overrides);
      writeFileSync(day.inputPath, "mine\n");
      writeFileSync(day.puzzlePath, BOTH_PARTS);
      const longAgo = new Date(AFTER_UNLOCK.getTime() - 3_600_000);
      utimesSync(day.puzzlePath, longAgo, longAgo);
      return { ...day, site };
    }

    test("is never replaced by a part-1-only page: an expired session", async () => {
      const { options, output, puzzlePath, site } = setupWithBothParts(PAGE);

      expect(await fetchDay(options)).toBe("failed");
      expect(site.requests).toHaveLength(1);
      expect(readFileSync(puzzlePath, "utf8")).toBe(BOTH_PARTS);

      const text = output.join("\n");
      expect(text).toContain("  ! days/03/puzzle.md kept as it is");
      expect(text).toContain("the site returned the logged-out page");
      expect(text).toContain("AOC_SESSION is missing or has expired");
      expect(text).not.toContain("written");
    });

    test("keeping it still counts towards the once-a-minute limit", async () => {
      const { options, site } = setupWithBothParts(PAGE);

      await fetchDay(options);
      await fetchDay(options);
      expect(site.requests).toHaveLength(1);
    });

    test("is kept without a session too, which is not a failure", async () => {
      const { options, output, puzzlePath } = setupWithBothParts(PAGE, {
        session: undefined,
      });

      expect(await fetchDay(options)).toBe("done");
      expect(readFileSync(puzzlePath, "utf8")).toBe(BOTH_PARTS);
      const text = output.join("\n");
      expect(text).toContain("  = days/03/puzzle.md kept as it is");
      expect(text).toContain("AOC_SESSION is missing or has expired");
    });

    test("is still refreshed by a page that has both parts", async () => {
      const { options, puzzlePath } = setupWithBothParts(SOLVED_PAGE);

      expect(await fetchDay(options)).toBe("done");
      expect(readFileSync(puzzlePath, "utf8")).toContain("Now unstack them.");
    });

    test("a part-1-only copy is replaced as before", async () => {
      const { options, puzzlePath } = setupWithBothParts(PAGE);
      writeFileSync(puzzlePath, "Source: x\n\n## Day 3: Old Title\n");
      const longAgo = new Date(AFTER_UNLOCK.getTime() - 3_600_000);
      utimesSync(puzzlePath, longAgo, longAgo);

      expect(await fetchDay(options)).toBe("done");
      expect(readFileSync(puzzlePath, "utf8")).toContain("Stacking Crates");
    });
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

  test("the refresh limit ends exactly one minute after the last fetch", async () => {
    const site = fakeSite({ "/day/3": { status: 200, body: PAGE } });
    const { options, inputPath, puzzlePath } = setup(site.http);
    writeFileSync(inputPath, "mine\n");
    const setAge = (ms: number) => {
      writeFileSync(puzzlePath, "old");
      const then = new Date(AFTER_UNLOCK.getTime() - ms);
      utimesSync(puzzlePath, then, then);
    };

    // One second short of a minute: still fresh, no request.
    setAge(PUZZLE_REFRESH_MS - 1_000);
    await fetchDay(options);
    expect(site.requests).toHaveLength(0);
    expect(readFileSync(puzzlePath, "utf8")).toBe("old");

    // A minute to the second: the limit is over.
    setAge(PUZZLE_REFRESH_MS);
    await fetchDay(options);
    expect(site.requests).toHaveLength(1);
    expect(readFileSync(puzzlePath, "utf8")).toContain("Stacking Crates");

    // A file dated in the future (a clock change) does not block refreshing.
    setAge(-5_000);
    await fetchDay(options);
    expect(site.requests).toHaveLength(2);
  });
});
