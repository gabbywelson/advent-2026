import { describe, expect, test } from "bun:test";
import { decodeEntities, htmlToMarkdown, puzzleToMarkdown } from "./html.ts";

const BASE = "https://adventofcode.com/2026/day/1";
const md = (html: string) => htmlToMarkdown(html, BASE);

describe("decodeEntities", () => {
  test("decodes named and numeric entities", () => {
    expect(decodeEntities("a &lt; b &gt; c &amp;&amp; d")).toBe(
      "a < b > c && d",
    );
    expect(decodeEntities("&quot;hi&quot; &#39;x&#x27; &apos;")).toBe(
      "\"hi\" 'x' '",
    );
    expect(decodeEntities("a&nbsp;b")).toBe("a b");
  });

  test("leaves unknown entities and bare ampersands alone", () => {
    expect(decodeEntities("&bogus; R&D")).toBe("&bogus; R&D");
  });

  test("decodes the comparison, arrow and punctuation entities puzzles use", () => {
    expect(decodeEntities("&le;&ge;&ne;&rarr;&larr;&minus;&times;")).toBe(
      "≤≥≠→←−×",
    );
    expect(decodeEntities("&hellip;&mdash;&ndash;")).toBe("…—–");
    // A non-breaking space becomes an ordinary one: easier to read and search.
    expect(decodeEntities("&nbsp;")).toBe(" ");
  });

  test("leaves a numeric entity that is not a character as written", () => {
    // String.fromCodePoint throws a RangeError on these.
    expect(decodeEntities("a &#99999999; b")).toBe("a &#99999999; b");
    expect(decodeEntities("&#x110000;")).toBe("&#x110000;");
    expect(decodeEntities("&#xFFFFFFFFFF;")).toBe("&#xFFFFFFFFFF;");
    expect(decodeEntities(`&#${"9".repeat(400)};`)).toBe(
      `&#${"9".repeat(400)};`,
    );
    // The last real code point still decodes.
    expect(decodeEntities("&#x10FFFF;")).toBe("\u{10FFFF}");
    expect(decodeEntities("&#127876;")).toBe("🎄");
  });
});

describe("htmlToMarkdown", () => {
  test("headings lose the site's decoration", () => {
    expect(md("<h2>--- Day 1: Sorting Socks ---</h2>")).toBe(
      "## Day 1: Sorting Socks",
    );
    expect(md('<h2 id="part2">--- Part Two ---</h2>')).toBe("## Part Two");
  });

  test("paragraphs are separated by a blank line and re-flowed", () => {
    expect(md("<p>One\ntwo   three.</p>\n<p>Four.</p>")).toBe(
      "One two three.\n\nFour.",
    );
  });

  test("em becomes bold, code becomes inline code", () => {
    expect(md("<p>Add <code>1</code> and <em>two</em>.</p>")).toBe(
      "Add `1` and **two**.",
    );
  });

  test("highlighted code is bold code, either way round", () => {
    expect(md("<p>is <code><em>42</em></code>.</p>")).toBe("is **`42`**.");
    expect(md("<p>is <em><code>42</code></em>.</p>")).toBe("is **`42`**.");
  });

  test("code keeps its characters literally", () => {
    expect(md("<p><code>a*b &lt; c_d</code></p>")).toBe("`a*b < c_d`");
    expect(md("<p><code>tick ` here</code></p>")).toBe("``tick ` here``");
  });

  test("prose escapes characters Markdown would act on", () => {
    expect(md("<p>2 * 3 &lt; 7, a_b and _c_</p>")).toBe(
      "2 \\* 3 \\< 7, a_b and \\_c\\_",
    );
  });

  test("pre blocks become fenced code with entities decoded and tags dropped", () => {
    expect(md("<pre><code>a &lt; <em>b</em>\n  c\n</code></pre>")).toBe(
      "```\na < b\n  c\n```",
    );
  });

  test("a pre block containing a fence gets a longer fence", () => {
    expect(md("<pre><code>```\nx</code></pre>")).toBe("````\n```\nx\n````");
  });

  test("unordered and ordered lists", () => {
    expect(md("<ul>\n<li>One <code>1</code></li>\n<li>Two</li>\n</ul>")).toBe(
      "- One `1`\n- Two",
    );
    expect(md("<ol><li>One</li><li>Two</li></ol>")).toBe("1. One\n2. Two");
  });

  test("nested lists are indented under their item", () => {
    expect(
      md("<ul><li>A<ul><li>B</li><li>C</li></ul></li><li>D</li></ul>"),
    ).toBe("- A\n  - B\n  - C\n- D");
  });

  test("links are made absolute", () => {
    expect(md('<p>See <a href="/2026/day/2">day 2</a>.</p>')).toBe(
      "See [day 2](https://adventofcode.com/2026/day/2).",
    );
    expect(
      md('<p><a href="https://example.com/x" target="_blank">out</a></p>'),
    ).toBe("[out](https://example.com/x)");
  });

  test("spans keep their text and drop their title", () => {
    expect(md('<p>A <span title="hover text">joke</span>.</p>')).toBe(
      "A joke.",
    );
  });

  test("spaces inside emphasis move outside it", () => {
    expect(md("<p>a<em> b </em>c</p>")).toBe("a **b** c");
  });

  test("comments, scripts and unknown wrappers do not leak", () => {
    expect(
      md("<div><!-- hi --><p>Text</p><script>var x = 1;</script></div>"),
    ).toBe("Text");
  });

  test("scripts and styles are skipped whole, and the text after them is kept", () => {
    // The "<b" in the code used to be read as a tag that swallowed the rest.
    expect(
      md(
        "<p>Before.</p><script>if (a<b) { write('</p><p>'); }</script><p>After.</p>",
      ),
    ).toBe("Before.\n\nAfter.");
    expect(
      md(
        '<p>One<style type="text/css">p > a<b { color: red }</style> two.</p><p>Three.</p>',
      ),
    ).toBe("One two.\n\nThree.");
    expect(md("<p>A</p><SCRIPT>x<y</SCRIPT ><p>B</p>")).toBe("A\n\nB");
  });

  test("an inline code span holding only a space stays visible", () => {
    expect(md("<p>Split on <code> </code> (a space).</p>")).toBe(
      "Split on ` ` (a space).",
    );
    expect(md("<p>Tabs <code>\t\t</code> too.</p>")).toBe("Tabs ` ` too.");
    expect(md("<p>An empty<code></code> span is dropped.</p>")).toBe(
      "An empty span is dropped.",
    );
  });

  test("blank lines inside a code block within a list item survive", () => {
    expect(
      md(
        "<ul><li><p>Like so:</p><pre><code>a\n\n- b\n\n1. c\n</code></pre></li><li>Next</li></ul>",
      ),
    ).toBe(
      [
        "- Like so:",
        "",
        "  ```",
        "  a",
        "",
        "  - b",
        "",
        "  1. c",
        "  ```",
        "- Next",
      ].join("\n"),
    );
  });

  test("two paragraphs in one list item stay two paragraphs", () => {
    expect(
      md(
        "<ol><li><p>First.</p><p>- 5 is negative.</p><p>1. is one.</p></li></ol>",
      ),
    ).toBe(
      ["1. First.", "", "   \\- 5 is negative.", "", "   1\\. is one."].join(
        "\n",
      ),
    );
  });

  test("a nested list still sits directly under its item, and text after it is spaced", () => {
    expect(md("<ul><li><p>A</p><ul><li>B</li></ul><p>C</p></li></ul>")).toBe(
      ["- A", "  - B", "", "  C"].join("\n"),
    );
  });

  test("a paragraph that starts like a heading, list or quote is escaped", () => {
    expect(md("<p># not a heading</p>")).toBe("\\# not a heading");
    expect(md("<p>### still not</p>")).toBe("\\### still not");
    expect(md("<p>- not a list</p>")).toBe("\\- not a list");
    expect(md("<p>+ not a list</p>")).toBe("\\+ not a list");
    expect(md("<p>&gt; not a quote</p>")).toBe("\\> not a quote");
    expect(md("<p>1. not a list</p>")).toBe("1\\. not a list");
    expect(md("<p>12) not a list</p>")).toBe("12\\) not a list");
    expect(md("<p>---</p>")).toBe("\\---");
    // Every line of a paragraph can start a block, not just the first.
    expect(md("<p>Rules:<br>- one<br>2. two</p>")).toBe(
      "Rules:\n\\- one\n2\\. two",
    );
    // Text outside any <p> is a paragraph too.
    expect(md("<div># loose text</div>")).toBe("\\# loose text");
  });

  test("ordinary paragraphs that merely contain those characters are untouched", () => {
    expect(md("<p>-5 is negative, 3.5 is not whole, #1 wins.</p>")).toBe(
      "-5 is negative, 3.5 is not whole, #1 wins.",
    );
    expect(md("<p>Day 1. Then - a dash, a # and a +.</p>")).toBe(
      "Day 1. Then - a dash, a # and a +.",
    );
    expect(md("<h2>--- Day 1: Sorting Socks ---</h2>")).toBe(
      "## Day 1: Sorting Socks",
    );
  });
});

/** A page in the same shape as an Advent of Code day page. Synthetic content. */
function page(main: string): string {
  return `<!DOCTYPE html>
<html lang="en-us">
<head><title>Day 1 - Advent of Code 2026</title></head>
<body>
<header><div><h1 class="title-global"><a href="/">Advent of Code</a></h1></div></header>
<div id="sidebar"><p>Sidebar text that must not appear.</p></div>
<main>
${main}
</main>
</body>
</html>`;
}

const PART_ONE = `<article class="day-desc"><h2>--- Day 1: Counting Pebbles ---</h2><p>The elves have <em>pebbles</em> &amp; need them counted. See the <a href="/2026/about">about page</a>.</p>
<p>For example:</p>
<pre><code>3 4
10 &lt;- big
</code></pre>
<ul>
<li>The first row holds <code>7</code> pebbles.</li>
<li>The second row holds <code><em>10</em></code>.</li>
</ul>
<p><em>How many pebbles are there?</em></p>
</article>`;

const PART_TWO = `<article class="day-desc"><h2 id="part2">--- Part Two ---</h2><p>Now count them <em>twice</em>.</p>
</article>`;

describe("puzzleToMarkdown", () => {
  test("converts an unsolved page: part 1 only", () => {
    const html = page(
      `${PART_ONE}\n<p>To play, please identify yourself via one of these services:</p>`,
    );
    expect(puzzleToMarkdown(html, BASE)).toEqual({
      parts: 1,
      markdown: `Source: https://adventofcode.com/2026/day/1

<!-- Local reference copy. Advent of Code asks that puzzle text is not republished: keep this file out of git. -->

## Day 1: Counting Pebbles

The elves have **pebbles** & need them counted. See the [about page](https://adventofcode.com/2026/about).

For example:

\`\`\`
3 4
10 <- big
\`\`\`

- The first row holds \`7\` pebbles.
- The second row holds **\`10\`**.

**How many pebbles are there?**
`,
    });
  });

  test("converts a solved page: both parts and the accepted answers", () => {
    const html = page(
      [
        PART_ONE,
        "<p>Your puzzle answer was <code>123</code>.</p>",
        PART_TWO,
        "<p>Your puzzle answer was <code>456</code>.</p>",
        '<p class="day-success">Both parts of this puzzle are complete!</p>',
      ].join("\n"),
    );
    const result = puzzleToMarkdown(html, BASE);
    expect(result?.parts).toBe(2);

    const markdown = result?.markdown ?? "";
    expect(markdown).toContain("## Day 1: Counting Pebbles");
    expect(markdown).toContain("## Part Two\n\nNow count them **twice**.");
    expect(markdown).toContain("Your puzzle answer was `123`.");
    expect(markdown).toContain("Your puzzle answer was `456`.");
    expect(markdown.indexOf("`123`")).toBeLessThan(
      markdown.indexOf("## Part Two"),
    );
  });

  test("leaves out everything outside the puzzle text", () => {
    const markdown = puzzleToMarkdown(page(PART_ONE), BASE)?.markdown ?? "";
    expect(markdown).not.toContain("Sidebar");
    expect(markdown).not.toContain("title-global");
    expect(markdown).not.toContain("</");
  });

  test("returns undefined when the page has no puzzle text", () => {
    expect(
      puzzleToMarkdown(page("<p>Please log in.</p>"), BASE),
    ).toBeUndefined();
    expect(puzzleToMarkdown("", BASE)).toBeUndefined();
  });
});
