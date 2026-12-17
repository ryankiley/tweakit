/* The keyboard where a pane, a host <dialog> or a screen reader is involved. A pane is portaled out of its row, so the
 * keys that work on a row (⌘Z, ⌥⌫) must reach it from the pane too. An Escape the panel takes is the panel's alone:
 * a host dialog stays open. Enter in a number field commits without dropping focus to <body>. And what the panel
 * announces lands where a screen reader still hears it, inside an open dialog. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, wait, key, pressBeside } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const mount = async (schema, opts, host = document.body) => {
  const p = tweaks("K", schema, opts);
  host.append(p.el);
  await p.ready;
  return p;
};
const openPane = async (row) => {
  row.querySelector("[aria-expanded]").click();
  await wait(60);
  return document.querySelector(".twk-portal.is-open");
};

test("Escape in the slider's inline editor, on a bezier handle and on a pick is the panel's: no host dialog's", async () => {
  const p = await mount({ size: [5, 0, 10, 1], ease: { type: "cubicbezier", value: [0.25, 0.1, 0.25, 1] }, n: 3 });
  try {
    const track = p.el.querySelector(".twk-slider");
    track.focus();
    key(track, { key: "Enter" });
    const input = p.el.querySelector(".twk-slider-input");
    assert.ok(input, "the editor opened");
    assert.equal(key(input, { key: "Escape" }).defaultPrevented, true, "the editor's Escape");

    const handle = p.el.querySelector(".twk-bezier-handle");
    handle.focus();
    assert.equal(key(handle, { key: "Escape" }).defaultPrevented, true, "a bezier handle's Escape");

    pressBeside(p, p.el.querySelector(".twk-number, .twk-controls > :last-child"));
    assert.ok(document.querySelector(".is-picked"), "a row is picked");
    assert.equal(key(document.body, { key: "Escape" }).defaultPrevented, true, "dropping the pick");
    assert.ok(!document.querySelector(".is-picked"), "the pick is dropped");
  } finally {
    p.destroy();
  }
});

test("in a motion's pane, Escape on a bezier handle is the pane's: it closes and focus goes back to the row", async () => {
  const p = await mount({ hover: { type: "motion", mode: "easing", curve: [0.25, 0.1, 0.25, 1], duration: 300 } });
  try {
    const pop = await openPane(p.el.querySelector(".twk-controls > *"));
    const handle = pop.querySelector(".twk-bezier-handle");
    handle.focus();
    key(handle, { key: "Escape" });
    await wait(10);
    assert.ok(!pop.classList.contains("is-open"), "the pane closed");
    assert.ok(
      document.activeElement?.matches(".twk-trigger"),
      `focus is on the row, not ${document.activeElement?.localName}`,
    );
  } finally {
    p.destroy();
  }
});

test("the slider's inline editor is named for its slider", async () => {
  const p = await mount({ size: [5, 0, 10, 1] });
  try {
    const track = p.el.querySelector(".twk-slider");
    track.focus();
    key(track, { key: "Enter" });
    assert.equal(p.el.querySelector(".twk-slider-input")?.getAttribute("aria-label"), "Size");
  } finally {
    p.destroy();
  }
});

test("Enter in a number field commits and keeps focus there, in a row and in a pane", async () => {
  const p = await mount({ n: { type: "number", value: 3 }, at: { type: "point", value: { x: 0, y: 10 } } });
  try {
    const row = p.el.querySelector("input.twk-num");
    row.focus();
    row.value = "5";
    key(row, { key: "Enter" });
    assert.equal(p.params.n, 5, "committed");
    assert.equal(document.activeElement, row, "focus stays");

    const pop = await openPane(p.el.querySelector(".twk-controls > :last-child"));
    const x = pop.querySelector("input.twk-num");
    x.focus();
    x.value = "7";
    key(x, { key: "Enter" });
    await wait(10);
    assert.equal(p.params.at.x, 7, "committed in the pane");
    assert.equal(document.activeElement, x, "focus stays in the pane");
    assert.ok(pop.classList.contains("is-open"), "the pane stays open");
  } finally {
    p.destroy();
  }
});

test("the Hue and Alpha strips take Page Up and Page Down, a tenth of their range", async () => {
  const p = await mount({ tint: "oklch(60% 0.1 200 / 0.5)" });
  try {
    const pop = await openPane(p.el.querySelector(".twk-controls > *"));
    const hue = pop.querySelector(".twk-wg-hue"),
      alpha = pop.querySelector(".twk-wg-alpha");
    const now = (s) => +s.getAttribute("aria-valuenow");
    const h0 = now(hue);
    assert.equal(key(hue, { key: "PageUp" }).defaultPrevented, true, "the page doesn't scroll");
    assert.ok(Math.abs(now(hue) - (h0 + 36)) < 1, `hue ${h0} → ${now(hue)}`);
    key(hue, { key: "PageDown" });
    assert.ok(Math.abs(now(hue) - h0) < 1, "and back");
    const a0 = now(alpha);
    assert.equal(key(alpha, { key: "PageDown" }).defaultPrevented, true);
    assert.ok(now(alpha) < a0, `alpha ${a0} → ${now(alpha)}`);
  } finally {
    p.destroy();
  }
});

test("a pane is a dialog named for its row, and its trigger says it opens one; a list keeps its listbox", async () => {
  const p = await mount({
    tint: "#ff8800",
    at: { type: "point", value: { x: 0, y: 10 } },
    blend: ["normal", "multiply"],
  });
  try {
    const rows = [...p.el.querySelectorAll(".twk-controls > *")];
    for (const [i, name] of [
      [0, "Tint"],
      [1, "At"],
    ]) {
      const pop = await openPane(rows[i]);
      assert.equal(pop.getAttribute("role"), "dialog", name);
      assert.equal(pop.getAttribute("aria-label"), name, "the row's label, not its readout");
      assert.equal(rows[i].querySelector("[aria-expanded]").getAttribute("aria-haspopup"), "dialog");
      key(pop, { key: "Escape" });
      await wait(10);
    }
    const list = await openPane(rows[2]);
    assert.equal(list.getAttribute("role"), "listbox");
    assert.equal(rows[2].querySelector("[aria-expanded]").getAttribute("aria-haspopup"), "listbox");
  } finally {
    p.destroy();
  }
});

test("a tabs control's tablist is named", async () => {
  const p = await mount({ more: { type: "tabs", label: "Sections", pages: { One: { a: 1 }, Two: { b: 2 } } } });
  try {
    assert.equal(p.el.querySelector("[role=tablist]").getAttribute("aria-label"), "Sections");
  } finally {
    p.destroy();
  }
});

test("⌘Z with focus in a pane undoes, as with focus on its row", async () => {
  const p = await mount({ tint: "#7c5cff" }, { undo: true });
  try {
    await wait(400); // the base step
    const pop = await openPane(p.el.querySelector(".twk-controls > *"));
    const hue = pop.querySelector(".twk-wg-hue");
    hue.focus();
    key(hue, { key: "ArrowRight" });
    assert.notEqual(p.params.tint, "#7c5cff", "edited");
    await wait(400);
    key(hue, { key: "z", metaKey: true });
    assert.equal(p.params.tint, "#7c5cff", "undone");
  } finally {
    p.destroy();
  }
});

test("⌥⌫ with focus in a pane resets its row, as with focus on the row", async () => {
  const p = await mount({
    tint: "#7c5cff",
    drop: { type: "shadow", x: 0, y: 8, blur: 24, spread: 0, color: "#0000002e" },
  });
  try {
    const rows = [...p.el.querySelectorAll(".twk-controls > *")];
    p.set("tint", "#ff0000");
    let pop = await openPane(rows[0]);
    const hue = pop.querySelector(".twk-wg-hue");
    hue.focus();
    assert.equal(key(hue, { key: "Backspace", altKey: true }).defaultPrevented, true);
    assert.equal(p.params.tint, "#7c5cff", "the color is back");
    key(pop, { key: "Escape" });
    await wait(10);

    p.set("drop", { x: 5 });
    pop = await openPane(rows[1]);
    const x = pop.querySelector("input.twk-num");
    x.focus();
    key(x, { key: "Backspace", altKey: true });
    assert.equal(p.params.drop.x, 0, "the shadow is back");
  } finally {
    p.destroy();
  }
});

test("what the panel announces lands inside the open dialog it's in, where a modal one leaves it heard", async () => {
  const dialog = document.createElement("dialog");
  dialog.setAttribute("open", "");
  document.body.append(dialog);
  const p = await mount({ n: 3 }, {}, dialog);
  try {
    const copy = p.el.querySelector(".twk-toolbar-btn--swap");
    copy.focus();
    copy.dispatchEvent(new window.MouseEvent("click", { bubbles: true, shiftKey: true })); // nothing changed: says so
    await wait(150);
    const sr = document.querySelector(".twk-sr[role=status]");
    assert.equal(sr.textContent, "Nothing has changed");
    assert.equal(sr.parentNode, dialog, "in the dialog");

    // out of it again, it goes back to <body>
    dialog.removeAttribute("open");
    document.body.focus();
    const q = await mount({ m: 1 });
    const c2 = q.el.querySelector(".twk-toolbar-btn--swap");
    c2.focus();
    c2.dispatchEvent(new window.MouseEvent("click", { bubbles: true, shiftKey: true }));
    await wait(150);
    assert.equal(sr.parentNode, document.body);
    q.destroy();
  } finally {
    p.destroy();
    dialog.remove();
  }
});
