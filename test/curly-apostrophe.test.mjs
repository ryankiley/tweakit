/* Copy people read takes the curly apostrophe: "isn’t", "the panel’s", "<code>color</code>’s", "editors’ labels".
 * The keyboard types ', and no formatter can tell it from a quote, so this reads every string the kit or its docs
 * show (a JS or TS literal outside comments, Markdown outside code) and fails on a straight one. Code stays straight:
 * <code>, <pre> and <kbd> in a literal, a literal held under css, code or text (a sample, a stylesheet, a prompt
 * shown as code), and Markdown's fences and inline code. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

// between letters, after code (`x`’s, </code>’s), or a plural's possessive before a space or a stop
const STRAIGHT = /(?<=[\p{L}\p{N}]\\?)'(?=\p{L})|(?<=[>`])'(?=s\b)|(?<=\p{L}s)'(?=[\s,.;:)])/gu;
const CODE_KEYS = new Set(["css", "code", "text"]);

// [start, end) of each literal's text in JS source, past comments and regex literals, nested templates included
function literals(src) {
  const spans = [];
  const stack = [];
  let i = 0,
    depth = 0,
    prev = "";
  const keyBefore = (at) => /(\w+)\s*:\s*$/.exec(src.slice(Math.max(0, at - 40), at))?.[1];
  const regexOk = () => prev === "" || "(,=:[!&|?{};+-*%<>~^".includes(prev);
  const template = (skip) => {
    const s = i;
    while (i < src.length) {
      const c = src[i];
      if (c === "\\") i += 2;
      else if (c === "`") {
        if (!skip) spans.push([s, i]);
        i++;
        prev = "`";
        return;
      } else if (c === "$" && src[i + 1] === "{") {
        if (!skip) spans.push([s, i]);
        i += 2;
        stack.push([depth, skip]);
        depth = 0;
        prev = "{";
        return;
      } else i++;
    }
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") while (i < src.length && src[i] !== "\n") i++;
    else if (c === "/" && src[i + 1] === "*") i = src.indexOf("*/", i + 2) + 2 || src.length;
    else if (c === "'" || c === '"') {
      const skip = CODE_KEYS.has(keyBefore(i));
      const s = ++i;
      while (i < src.length && src[i] !== c && src[i] !== "\n") i += src[i] === "\\" ? 2 : 1;
      if (!skip) spans.push([s, i]);
      i++;
      prev = c;
    } else if (c === "`") {
      const skip = CODE_KEYS.has(keyBefore(i));
      i++;
      template(skip);
    } else if (c === "/" && regexOk()) {
      let cls = false;
      for (i++; i < src.length && src[i] !== "\n"; i++) {
        if (src[i] === "\\") i++;
        else if (src[i] === "[") cls = true;
        else if (src[i] === "]") cls = false;
        else if (src[i] === "/" && !cls) break;
      }
      i++;
      prev = "/";
    } else {
      if (c === "{") depth++;
      if (c === "}") {
        if (depth === 0 && stack.length) {
          let skip;
          [depth, skip] = stack.pop();
          i++;
          template(skip);
          continue;
        }
        depth--;
      }
      if (!/\s/.test(c)) prev = c;
      i++;
    }
  }
  // within each literal, leave out <code>, <pre> and <kbd>
  return spans.flatMap(([s, e]) => {
    const out = [];
    let at = s;
    for (const m of src.slice(s, e).matchAll(/<(code|pre|kbd)\b[^>]*>[\s\S]*?<\/\1>/g)) {
      out.push([at, s + m.index]);
      at = s + m.index + m[0].length;
    }
    out.push([at, e]);
    return out;
  });
}

function markdownProse(src) {
  const out = [];
  let fence = false,
    pos = 0;
  for (const line of src.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (!fence) {
      let at = 0;
      for (const m of line.matchAll(/`[^`]*`/g)) {
        out.push([pos + at, pos + m.index]);
        at = m.index + m[0].length;
      }
      out.push([pos + at, pos + line.length]);
    }
    pos += line.length + 1;
  }
  return out;
}

const files = execFileSync("git", ["ls-files", "src/*.ts", "site/*.mjs", "site/**/*.mjs", "site/*.js", "*.md"], {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);

test("copy uses the curly apostrophe, not a straight one", () => {
  assert.ok(files.length > 40, "found the kit's and the docs' files");
  const found = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    const prose = f.endsWith(".md") ? markdownProse(src) : literals(src);
    for (const m of src.matchAll(STRAIGHT)) {
      if (!prose.some(([s, e]) => m.index >= s && m.index < e)) continue;
      const line = src.slice(0, m.index).split("\n").length;
      const ls = src.lastIndexOf("\n", m.index - 1) + 1;
      found.push(`${f}:${line}  ${src.slice(Math.max(ls, m.index - 30), m.index + 20).trim()}`);
    }
  }
  assert.deepEqual(found, [], "write ’ (U+2019) for these");
});

test("the check sees an apostrophe in copy and leaves code alone", () => {
  const hits = (src) =>
    [...src.matchAll(STRAIGHT)].filter((m) => literals(src).some(([s, e]) => m.index >= s && m.index < e)).length;
  assert.equal(hits("const a = \"it's\"; // it's a comment"), 1);
  assert.equal(hits("x = { prose: `<p>the <code>it's</code> panel's</p>`, code: `// it's` };"), 1);
  assert.equal(hits("t = `${a ? `editors' labels` : ''} done`; const r = /it's/;"), 1);
  assert.equal(hits("y = { css: `/* the page's rule */`, text: `this project's prompt` };"), 0);
});
