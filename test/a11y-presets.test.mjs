/* The presets pane is a name field and buttons, not a list of menu items: the toolbar button says it opens a dialog,
 * and the pane is one, named. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, armPresets, wait } from "./_helpers.mjs";

const { tweaks } = await loadSingle();

test("the presets button opens a named dialog, not a menu", async () => {
  localStorage.clear();
  const p = tweaks("Pre", { x: 1 }, { persist: "a11y-presets" });
  document.body.append(p.el);
  await p.ready;
  try {
    const b = await armPresets(p);
    assert.equal(b.getAttribute("aria-haspopup"), "dialog");
    b.click();
    await wait(30);
    const pane = document.querySelector(".twk-presets-menu");
    assert.equal(pane.getAttribute("role"), "dialog");
    assert.equal(pane.getAttribute("aria-label"), "Presets");
    assert.equal(b.getAttribute("aria-expanded"), "true");
  } finally {
    p.destroy();
    localStorage.clear();
  }
});
