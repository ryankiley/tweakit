/* An interval's press: within 8px of an end it takes that end from where it is (no jump to the pointer), inside the
 * band it takes both ends with the width kept, and beside the band it sets the nearer end there. Each handle's ARIA
 * bounds are the other end, and `unit` labels the readout and the value text. jsdom lays out nothing, so the track's
 * rect is stubbed: 100px wide over 0–100, a pixel a unit. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, ptr } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const box = () => ({ left: 0, top: 0, width: 100, height: 32, right: 100, bottom: 32, x: 0, y: 0 });
const mount = async (schema) => {
  const p = tweaks("I", schema);
  document.body.append(p.el);
  await p.ready;
  const track = p.el.querySelector(".twk-interval");
  track.parentElement.getBoundingClientRect = box;
  const at = (type, x) =>
    track.dispatchEvent(ptr(type, { clientX: x, clientY: 10, buttons: type === "pointerup" ? 0 : 1 }));
  return { p, track, at };
};

test("a press on an end drags it from where it was, with no jump to the pointer", async () => {
  const { p, at } = await mount({ span: [[20, 80], 0, 100, 1] });
  try {
    at("pointerdown", 24); // 4px right of the low end
    assert.deepEqual(p.params.span, [20, 80], "the press alone moves nothing");
    at("pointermove", 34);
    assert.deepEqual(p.params.span, [30, 80], "the end moved as far as the pointer did");
    at("pointerup", 34);
    at("pointerdown", 77);
    at("pointermove", 67);
    assert.deepEqual(p.params.span, [30, 70]);
    at("pointerup", 67);
  } finally {
    p.destroy();
  }
});

test("a press inside the band moves both ends, keeping the width, and stops the band at the bounds", async () => {
  const { p, track, at } = await mount({ span: [[20, 80], 0, 100, 1] });
  try {
    at("pointerdown", 50);
    assert.ok(track.classList.contains("is-band"));
    at("pointermove", 60);
    assert.deepEqual(p.params.span, [30, 90]);
    at("pointermove", 95);
    assert.deepEqual(p.params.span, [40, 100], "held at the top bound, still 60 wide");
    at("pointermove", 0);
    assert.deepEqual(p.params.span, [0, 60], "and at the bottom one");
    at("pointerup", 0);
    assert.ok(!track.classList.contains("is-band"));
  } finally {
    p.destroy();
  }
});

test("a press beside the band sets the nearer end there", async () => {
  const { p, at } = await mount({ span: [[20, 80], 0, 100, 1] });
  try {
    at("pointerdown", 5);
    assert.deepEqual(p.params.span, [5, 80]);
    at("pointerup", 5);
    at("pointerdown", 95);
    assert.deepEqual(p.params.span, [5, 95]);
    at("pointerup", 95);
  } finally {
    p.destroy();
  }
});

test("each end's ARIA bounds are the other end, and the unit labels the readout and value text", async () => {
  const { p } = await mount({ span: { type: "interval", value: [20, 80], min: 0, max: 100, step: 1, unit: "px" } });
  try {
    const [lo, hi] = p.el.querySelectorAll(".twk-interval [role=slider]");
    const aria = (h) => ["valuemin", "valuenow", "valuemax", "valuetext"].map((k) => h.getAttribute(`aria-${k}`));
    assert.deepEqual(aria(lo), ["0", "20", "80", "20 px"]);
    assert.deepEqual(aria(hi), ["20", "80", "100", "80 px"]);
    assert.equal(p.el.querySelector(".twk-interval .twk-slider-value").textContent, "20 – 80 px");
    p.set("span", [10, 40]);
    assert.deepEqual(aria(lo), ["0", "10", "40", "10 px"]);
    assert.deepEqual(aria(hi), ["10", "40", "100", "40 px"]);
  } finally {
    p.destroy();
  }
});
