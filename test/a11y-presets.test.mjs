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

// The menu is built on the first press; a host word that throws while it's built leaves no dead button.
test("a presets menu whose build throws is built again on the next press, and the throw is reported", async () => {
  localStorage.clear();
  let calls = 0;
  const p = tweaks(
    "Pre",
    { x: 1 },
    {
      persist: "a11y-presets-throw",
      strings: {
        presetName: () => {
          if (++calls === 1) throw new Error("a word that throws once");
          return "Name";
        },
      },
    },
  );
  document.body.append(p.el);
  await p.ready;
  const errors = [],
    err = console.error;
  console.error = (...a) => errors.push(a.map(String).join(" "));
  try {
    const b = p.el.querySelector('.twk-toolbar-btn[aria-haspopup="dialog"]');
    b.click();
    await wait(60);
    assert.equal(document.querySelector(".twk-presets-menu.is-open"), null);
    assert.ok(
      errors.some((e) => e.includes("a word that throws once")),
      "reported, not swallowed",
    );
    b.click();
    await wait(60);
    assert.ok(document.querySelector(".twk-presets-menu.is-open"), "the next press builds it and opens it");
  } finally {
    console.error = err;
    p.destroy();
    localStorage.clear();
  }
});
