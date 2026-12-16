/* A slider and an interval measure their track, label and readout when one of them changes size (a ResizeObserver),
 * not on every move: a render that wrote styles and then read layout laid the panel out twice a frame through a drag.
 * jsdom has no ResizeObserver or layout, so both are stubbed here; without the observer each render reads, as the rest
 * of the suite runs. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { readFile } from "node:fs/promises";
import { loadSingle } from "./_helpers.mjs";

const css = await readFile(new URL("../src/tweaks.css", import.meta.url), "utf8");

const observers = [];
globalThis.ResizeObserver = class {
  constructor(cb) {
    this.cb = cb;
    this.targets = [];
    observers.push(this);
  }
  observe(t) {
    this.targets.push(t);
  }
  disconnect() {}
};
const { tweaks } = await loadSingle();

// offsetLeft and offsetWidth of `el`, each read counted
const box = (el, left, width, reads) => {
  for (const [k, v] of [
    ["offsetLeft", left],
    ["offsetWidth", width],
  ])
    Object.defineProperty(el, k, {
      configurable: true,
      get() {
        reads.n++;
        return typeof v === "function" ? v() : v;
      },
    });
};
const laidOut = (row) => {
  const wrap = row.querySelector(".twk-slider-wrap"),
    label = row.querySelector(".twk-slider-label"),
    value = row.querySelector(".twk-slider-value"),
    reads = { n: 0 },
    size = { value: 30 };
  box(wrap, 0, 200, reads);
  box(label, 12, 40, reads); // 12 to 52
  box(
    value,
    () => 190 - size.value,
    () => size.value,
    reads,
  ); // right-aligned, 10 in
  const ro = observers.find((o) => o.targets.includes(wrap));
  assert.deepEqual(ro.targets, [wrap, label, value], "all three boxes are watched");
  return { label, reads, size, ro };
};

test("a slider measures when a box changes size, and a move reads no layout", async () => {
  const p = tweaks("M", { size: [50, 0, 100, 1] });
  document.body.append(p.el);
  await p.ready;
  try {
    const track = p.el.querySelector(".twk-slider"),
      { label, reads, size, ro } = laidOut(p.el);
    ro.cb(); // laid out
    assert.equal(label.style.maxWidth, "140px", "the label's room: 200 less the 30 readout and 30 of insets");
    const n = reads.n;
    p.set("size", 10); // the handle at 11 to 14, over the label
    assert.ok(track.classList.contains("is-dodge"));
    p.set("size", 50); // at 91: clear of both
    assert.ok(!track.classList.contains("is-dodge"));
    p.set("size", 90); // at 171, over the readout (160 to 190)
    assert.ok(track.classList.contains("is-dodge"));
    assert.equal(reads.n, n, "three moves, no layout read");
    size.value = 60; // a longer readout
    ro.cb();
    assert.equal(label.style.maxWidth, "110px", "re-measured when the readout grew");
    p.set("size", 70); // at 131: now under the wider readout (130 to 190)
    assert.ok(track.classList.contains("is-dodge"));
  } finally {
    p.destroy();
  }
});

// The handle rides 9px inside the fill's edge, so a value just past the default puts it on the default's tick: the row
// is marked then, and the stylesheet drops the tick while the handle shows.
test("a slider knows when its handle stands on the default's tick", async () => {
  const p = tweaks("MT", { size: [50, 0, 100, 1] }); // 200px wide: the tick at 100
  document.body.append(p.el);
  await p.ready;
  try {
    const track = p.el.querySelector(".twk-slider"),
      { ro } = laidOut(p.el);
    ro.cb();
    assert.ok(!track.classList.contains("is-over"), "at the default the handle is at 91, short of the tick");
    p.set("size", 54); // the handle from 99 to 102
    assert.ok(track.classList.contains("is-over") && track.classList.contains("is-moved"));
    p.set("size", 60); // from 111
    assert.ok(!track.classList.contains("is-over") && track.classList.contains("is-moved"), "clear of it");
    p.set("size", 46); // from 83
    assert.ok(!track.classList.contains("is-over"));
    assert.match(
      css,
      /\.twk-slider\.is-over:is\(\.is-hover, \.is-active, :focus-within\) \.twk-slider-default \{ opacity: 0; \}/,
      "the tick gives way while the handle shows",
    );
  } finally {
    p.destroy();
  }
});

test("an interval's handles dodge from the same measurements", async () => {
  const p = tweaks("MI", { span: { type: "interval", value: [20, 80], min: 0, max: 100 } });
  document.body.append(p.el);
  await p.ready;
  try {
    const [lo, hi] = p.el.querySelectorAll(".twk-interval [role=slider]"),
      { reads, ro } = laidOut(p.el);
    ro.cb();
    assert.ok(lo.classList.contains("is-dodge"), "the low end at 38.5, over the label");
    assert.ok(hi.classList.contains("is-dodge"), "the high end at 158.5 to 161.5, over the readout");
    const n = reads.n;
    p.set("span", [60, 70]);
    assert.ok(!lo.classList.contains("is-dodge") && !hi.classList.contains("is-dodge"));
    assert.equal(reads.n, n, "a move reads no layout");
  } finally {
    p.destroy();
  }
});
