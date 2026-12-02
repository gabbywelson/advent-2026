/**
 * A small HTML -> Markdown converter, just big enough for Advent of Code
 * puzzle pages. Pure: strings in, strings out.
 *
 * It works in two steps: `parse` builds a tree of elements and text, then
 * `renderBlocks` / `renderInline` walk the tree and write Markdown.
 */

type Element = {
  tag: string;
  attrs: Record<string, string>;
  children: Node[];
};

/** A string is a run of text straight from the HTML, entities still encoded. */
type Node = string | Element;

const VOID_TAGS = new Set(["br", "hr", "img", "input", "meta", "link", "wbr"]);

const BLOCK_TAGS = new Set([
  "article",
  "blockquote",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "main",
  "ol",
  "p",
  "pre",
  "section",
  "ul",
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  le: "≤",
  ge: "≥",
  ne: "≠",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  times: "×",
  minus: "−",
  rarr: "→",
  larr: "←",
  copy: "©",
};

/** The highest code point Unicode has. */
const MAX_CODE_POINT = 0x10ffff;

/**
 * Replace HTML entities with the characters they stand for.
 *
 * Anything it does not recognise is left exactly as written, including a
 * numeric entity that is not a real character (&#99999999;).
 *
 * @example
 * decodeEntities("a &lt; b &amp;&amp; c &#39;x&#x27;")   // "a < b && c 'x'"
 */
export function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z][a-zA-Z0-9]*));/g,
    (whole, decimal?: string, hex?: string, name?: string) => {
      if (name !== undefined) return NAMED_ENTITIES[name] ?? whole;
      const code =
        decimal !== undefined ? Number(decimal) : parseInt(hex ?? "", 16);
      // String.fromCodePoint throws on a number outside Unicode.
      return code <= MAX_CODE_POINT ? String.fromCodePoint(code) : whole;
    },
  );
}

function parseAttrs(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g;
  for (const match of source.matchAll(pattern)) {
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[match[1].toLowerCase()] = decodeEntities(value);
  }
  return attrs;
}

/**
 * Build a tree from HTML. Forgiving: unmatched closing tags are ignored.
 *
 * Scripts and styles are cut out first. Their contents are code, not markup,
 * and a "<" in that code would otherwise be read as the start of a tag and
 * swallow the text that follows.
 */
function parse(html: string): Node[] {
  const root: Element = { tag: "#root", attrs: {}, children: [] };
  const open: Element[] = [root];
  const visible = html.replace(
    /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    "",
  );
  const token =
    /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+|</g;

  for (const match of visible.matchAll(token)) {
    const [text, closing, name, attrSource] = match;
    const parent = open[open.length - 1];

    if (name === undefined) {
      if (!text.startsWith("<!--")) parent.children.push(text);
      continue;
    }

    const tag = name.toLowerCase();
    if (closing === "/") {
      const index = open.findLastIndex((element) => element.tag === tag);
      if (index > 0) open.length = index;
      continue;
    }

    const element: Element = {
      tag,
      attrs: parseAttrs(attrSource.replace(/\/\s*$/, "")),
      children: [],
    };
    parent.children.push(element);
    if (!VOID_TAGS.has(tag) && !attrSource.trimEnd().endsWith("/")) {
      open.push(element);
    }
  }
  return root.children;
}

/** All the text inside some nodes, tags dropped, entities decoded. */
function textContent(nodes: Node[]): string {
  return nodes
    .map((node) =>
      typeof node === "string"
        ? decodeEntities(node)
        : node.tag === "br"
          ? "\n"
          : textContent(node.children),
    )
    .join("");
}

function longestRun(text: string, char: string): number {
  let longest = 0;
  let current = 0;
  for (const c of text) {
    current = c === char ? current + 1 : 0;
    longest = Math.max(longest, current);
  }
  return longest;
}

/**
 * `code`, using more backticks if the code itself contains some. A span that
 * holds only whitespace is kept as one visible space: the text around it is
 * usually talking about that space.
 */
function codeSpan(text: string): string {
  const code = text.replace(/\s+/g, " ");
  if (code === "") return "";
  const ticks = "`".repeat(longestRun(code, "`") + 1);
  const padding = code.startsWith("`") || code.endsWith("`") ? " " : "";
  return `${ticks}${padding}${code}${padding}${ticks}`;
}

function codeFence(text: string): string {
  const code = text.replace(/^\n/, "").replace(/\n+$/, "");
  const fence = "`".repeat(Math.max(3, longestRun(code, "`") + 1));
  return `${fence}\n${code}\n${fence}`;
}

/** Stop characters in ordinary prose from being read as Markdown syntax. */
function escapeText(text: string): string {
  return text
    .replace(/[\\`*<]/g, "\\$&")
    .replace(/(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])/g, "\\_");
}

/**
 * Stop the start of a paragraph line from being read as a heading, a list
 * item or a quote: "# x" -> "\# x", "- x" -> "\- x", "1. x" -> "1\. x".
 */
function escapeBlockStart(text: string): string {
  return text
    .replace(/^(#{1,6}|-+|\+)(?=\s|$)/gm, "\\$1")
    .replace(/^>/gm, "\\>")
    .replace(/^(\d+)([.)])(?=\s|$)/gm, "$1\\$2");
}

/** Wrap text in a marker, keeping surrounding spaces outside it. */
function wrap(inner: string, marker: string): string {
  const core = inner.trim();
  if (core === "") return inner;
  const lead = inner.slice(0, inner.length - inner.trimStart().length);
  const trail = inner.slice(inner.trimEnd().length);
  return `${lead}${marker}${core}${marker}${trail}`;
}

function renderInline(nodes: Node[], baseUrl: string): string {
  return nodes
    .map((node): string => {
      if (typeof node === "string") {
        return escapeText(decodeEntities(node).replace(/\s+/g, " "));
      }
      const inner = () => renderInline(node.children, baseUrl);
      switch (node.tag) {
        case "code": {
          // <code><em>x</em></code> is how the site highlights a whole value.
          const only =
            node.children.length === 1 ? node.children[0] : undefined;
          const emphasised = typeof only === "object" && only.tag === "em";
          const span = codeSpan(textContent(node.children));
          return emphasised ? wrap(span, "**") : span;
        }
        case "em":
        case "strong":
        case "b":
          return wrap(inner(), "**");
        case "i":
          return wrap(inner(), "*");
        case "s":
        case "del":
          return wrap(inner(), "~~");
        case "a": {
          const href = node.attrs.href;
          if (href === undefined || href === "") return inner();
          return `[${inner().trim()}](${absoluteUrl(href, baseUrl)})`;
        }
        case "br":
          return "\n";
        case "script":
        case "style":
          return "";
        default:
          return inner();
      }
    })
    .join("");
}

function absoluteUrl(href: string, baseUrl: string): string {
  try {
    return new URL(href, baseUrl).href;
  } catch {
    return href;
  }
}

/** Tidy an inline run: no leading/trailing space, no spaces around line breaks. */
function tidy(inline: string): string {
  return inline.replace(/ *\n */g, "\n").trim();
}

/** One rendered block. `isList` lets a list item place a nested list snugly. */
type Block = { markdown: string; isList: boolean };

function joinBlocks(blocks: Block[]): string {
  return blocks.map((block) => block.markdown).join("\n\n");
}

function renderList(list: Element, baseUrl: string): string {
  const items = list.children.filter(
    (child): child is Element =>
      typeof child === "object" && child.tag === "li",
  );
  return items
    .map((item, index) => {
      const bullet = list.tag === "ol" ? `${index + 1}. ` : "- ";
      const indent = " ".repeat(bullet.length);

      // Blocks inside an item are separated by a blank line, except a nested
      // list, which sits directly under the text it belongs to.
      let body = "";
      for (const block of renderBlocks(item.children, baseUrl)) {
        const gap = body === "" ? "" : block.isList ? "\n" : "\n\n";
        body += gap + block.markdown;
      }

      const lines = body.split("\n");
      return (
        bullet +
        lines
          .map((line, i) => (i === 0 || line === "" ? line : indent + line))
          .join("\n")
      );
    })
    .join("\n");
}

/** Render nodes as a list of Markdown blocks (paragraphs, headings, ...). */
function renderBlocks(nodes: Node[], baseUrl: string): Block[] {
  const out: Block[] = [];
  const add = (markdown: string, isList = false) => {
    if (markdown !== "") out.push({ markdown, isList });
  };
  const paragraph = (inline: Node[]) =>
    add(escapeBlockStart(tidy(renderInline(inline, baseUrl))));

  let inlineRun: Node[] = [];
  const flush = () => {
    paragraph(inlineRun);
    inlineRun = [];
  };

  for (const node of nodes) {
    if (typeof node === "string" || !BLOCK_TAGS.has(node.tag)) {
      inlineRun.push(node);
      continue;
    }
    flush();

    switch (node.tag) {
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6": {
        const level = Number(node.tag[1]);
        // Advent of Code decorates its headings: "--- Day 1: Title ---".
        const title = tidy(renderInline(node.children, baseUrl))
          .replace(/^-+\s*/, "")
          .replace(/\s*-+$/, "");
        if (title !== "") add(`${"#".repeat(level)} ${title}`);
        break;
      }
      case "p":
        paragraph(node.children);
        break;
      case "pre":
        add(codeFence(textContent(node.children)));
        break;
      case "ul":
      case "ol":
        add(renderList(node, baseUrl), true);
        break;
      case "hr":
        add("---");
        break;
      case "blockquote":
        add(
          joinBlocks(renderBlocks(node.children, baseUrl)).replace(/^/gm, "> "),
        );
        break;
      default:
        out.push(...renderBlocks(node.children, baseUrl));
    }
  }
  flush();
  return out;
}

/**
 * Convert an HTML fragment to Markdown. Relative links are resolved against
 * `baseUrl`.
 *
 * @example
 * htmlToMarkdown("<p>Add <code>1</code> and <em>two</em>.</p>", "https://example.com/")
 * // "Add `1` and **two**."
 */
export function htmlToMarkdown(html: string, baseUrl: string): string {
  return joinBlocks(renderBlocks(parse(html), baseUrl));
}

export type PuzzleMarkdown = {
  markdown: string;
  /** How many puzzle parts the page showed: 1, or 2 once part 1 is solved. */
  parts: number;
};

/**
 * Pull the puzzle description out of an Advent of Code day page.
 *
 * Keeps the `<article class="day-desc">` blocks (one per visible part) and
 * the "Your puzzle answer was ..." lines between them, and drops the rest of
 * the page. Returns undefined when the page has no puzzle description.
 */
export function puzzleToMarkdown(
  html: string,
  sourceUrl: string,
): PuzzleMarkdown | undefined {
  const wanted =
    /<article\b[^>]*\bclass\s*=\s*["'][^"']*\bday-desc\b[^"']*["'][^>]*>[\s\S]*?<\/article>|<p>\s*Your puzzle answer was[\s\S]*?<\/p>/g;
  const pieces = html.match(wanted) ?? [];
  const parts = pieces.filter((piece) => piece.startsWith("<article")).length;
  if (parts === 0) return undefined;

  const body = pieces.map((piece) => htmlToMarkdown(piece, sourceUrl));
  const markdown = [
    `Source: ${sourceUrl}`,
    "<!-- Local reference copy. Advent of Code asks that puzzle text is not republished: keep this file out of git. -->",
    ...body,
  ].join("\n\n");
  return { markdown: `${markdown}\n`, parts };
}
