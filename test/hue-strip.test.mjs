/* The hue strip: a hue step keeps chroma's share of the plane's ceiling (the thumb's x on the plane), so a vivid color
 * stays vivid at every hue, and a color with no chroma keeps the hue it had instead of taking its float-noise hue,
 * unless it's an oklch() that names one. The strip's own paint needs layout, and jsdom drops oklch() from inline
 * styles, so it's checked in a browser. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, key } from "./_helpers.mjs";

const { createColorPicker } = await loadSingle();

const picker = async (value) => {
  const p = createColorPicker({ value, onChange: () => {} });
  document.body.append(p.el);
  await p.ready;
  const q = (s) => p.el.querySelector(s);
  return {
    p,
    hue: q(".twk-wg-hue"),
    plane: q(".twk-wg-area"),
    share: () => parseFloat(q(".twk-wg-thumb").style.left), // chroma's share of the row's ceiling, in %
    lch: () => /^oklch\(([\d.]+)% ([\d.]+) ([\d.]+|none)/.exec(p.get()).slice(1),
  };
};

test("a hue step keeps chroma's share of the ceiling, not chroma itself", async () => {
  const k = await picker("oklch(60% 0.12 140)");
  try {
    key(k.hue, { key: "ArrowRight", shiftKey: true });
    const s0 = k.share(), // the thumbs are placed from the first edit on
      c0 = k.lch()[1];
    key(k.hue, { key: "ArrowRight", shiftKey: true });
    const [l, c, h] = k.lch();
    assert.equal(h, "160");
    assert.equal(l, "60");
    assert.ok(c0 !== "0.12" && c !== c0, `chroma follows each hue's ceiling (0.12 → ${c0} → ${c})`);
    assert.ok(Math.abs(k.share() - s0) < 0.05, `the plane thumb stays put (${s0} → ${k.share()})`);
    for (let i = 0; i < 10; i++) key(k.hue, { key: "ArrowLeft", shiftKey: true });
    for (let i = 0; i < 10; i++) key(k.hue, { key: "ArrowRight", shiftKey: true });
    assert.equal(k.lch()[2], "160");
    assert.ok(Math.abs(k.share() - s0) < 0.05, "and a long run there and back doesn't drift");
  } finally {
    k.p.el.remove();
  }
});

test("a color with no chroma keeps the hue it had", async () => {
  const k = await picker("oklch(60% 0.1 250)");
  try {
    k.p.set("#808080");
    assert.equal(k.p.get(), "#808080", "the gray reads back as written");
    assert.equal(k.hue.getAttribute("aria-valuenow"), "250", "the strip's thumb stays at the hue it was at");
    const hex = (v) => {
      const sel = k.p.el.querySelector(".twk-color-mode");
      sel.value = "hex";
      sel.dispatchEvent(new window.Event("change"));
      const inp = k.p.el.querySelector(".twk-color-chan-input");
      inp.value = v;
      inp.dispatchEvent(new window.Event("change"));
    };
    hex("#333333");
    assert.equal(k.hue.getAttribute("aria-valuenow"), "250", "a typed gray too");
    const sel = k.p.el.querySelector(".twk-color-mode");
    sel.value = "oklch";
    sel.dispatchEvent(new window.Event("change"));
    key(k.plane, { key: "ArrowRight", shiftKey: true }); // chroma back up from nothing
    const h = +k.lch()[2];
    assert.ok(Math.abs(h - 250) < 0.5, `chroma comes back at the same hue (${h})`);
  } finally {
    k.p.el.remove();
  }
});

// oklch() says its hue outright, with no chroma too. A row built from oklch(50% 0 120) opened at 120, and the same
// string by set() (a reset, an undo, a restore) left the strip where it was, so the next edit went off in another hue
// than a fresh panel's would.
test("a hue written in oklch() is the color's at no chroma too, by set() as on a picker built from it", async () => {
  const built = await picker("oklch(50% 0 120)"),
    k = await picker("oklch(60% 0.1 250)");
  try {
    k.p.set("oklch(50% 0 120)");
    assert.equal(k.p.get(), "oklch(50% 0 120)", "it reads back as written");
    assert.equal(k.hue.getAttribute("aria-valuenow"), "120", "the strip goes to the hue it names");
    key(built.plane, { key: "ArrowRight", shiftKey: true }); // chroma up from nothing, on each
    key(k.plane, { key: "ArrowRight", shiftKey: true });
    assert.equal(built.lch()[2], "120");
    assert.equal(k.p.get(), built.p.get(), "and an edit lands where one on a fresh picker does");
    // `none` names no hue, and neither does another notation's gray: those keep the one the picker had.
    k.p.set("oklch(50% 0 none)");
    assert.equal(k.hue.getAttribute("aria-valuenow"), "120");
    k.p.set("oklch(60% 0.1 250)");
    k.p.set("hsl(120 0% 50%)");
    assert.equal(k.hue.getAttribute("aria-valuenow"), "250", "a gray in hsl() keeps the picker's hue");
  } finally {
    built.p.el.remove();
    k.p.el.remove();
  }
});
