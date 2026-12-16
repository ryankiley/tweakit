/* The panel's width is a token, 280px by default; theme-warnings.test.mjs sets it through a theme. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { distCss } from "./_helpers.mjs";

const css = distCss();

test("the default width is the --twk-width token, 280px", () => {
  assert.match(css, /--twk-width:\s*280px/);
  assert.match(css, /\.twk-panel\{[^}]*width:\s*var\(--twk-width\)/);
});
