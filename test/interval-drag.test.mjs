/* An interval's press: within 8px of an end it takes that end from where it is (no jump to the pointer), inside the
 * band it takes both ends with the width kept, and beside the band it sets the nearer end there. Each handle's ARIA
 * bounds are the other end, and `unit` labels the readout and the value text. jsdom lays out nothing, so the track's
 * rect is stubbed: 100px wide over 0–100, a pixel a unit. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, ptr } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const box = (width = 100) => ({ left: 0, top: 0, width, height: 32, right: width, bottom: 32, x: 0, y: 0 });
const mount = async (schema, width) => {
  const p = tweaks("I", schema);
  document.body.append(p.el);
  await p.ready;
  const track = p.el.querySelector(".twk-interval");
  track.parentElement.getBoundingClientRect = () => box(width);
  const at = (type, x, y = 10) =>
    track.dispatchEvent(ptr(type, { clientX: x, clientY: y, buttons: type === "pointerup" ? 0 : 1 }));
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
    at("pointermove", 60);
    assert.deepEqual(p.params.span, [30, 90]);
    at("pointermove", 95);
    assert.deepEqual(p.params.span, [40, 100], "held at the top bound, still 60 wide");
    at("pointermove", 0);
    assert.deepEqual(p.params.span, [0, 60], "and at the bottom one");
    at("pointerup", 0);
  } finally {
    p.destroy();
  }
});

// The band's width through a drag, at every pixel of the track. A decimal step is where it went wrong: each end was
// rounded to the grid on its own, and where the two fell on a tie (0.25 and 0.65 by 0.1) float noise sent one up and
// the other down, so the band came back a step narrower or wider and stayed that way. The tracks are the width a
// panel gives a row (260px) and a round one, over ranges whose steps don't land on whole pixels.
test("a band dragged over a decimal step keeps its width at every pixel, on the grid, and reaches both bounds", async () => {
  for (const [value, min, max, step, width] of [
    [[0.3, 0.7], 0, 1, 0.1, 260],
    [[1, 4], 0, 13, 0.1, 260],
    [[0.2, 0.6], 0, 1.3, 0.01, 260],
    [[2, 5], 0, 10, 0.1, 200],
    [[-0.5, 0.25], -1, 1, 0.05, 260],
  ]) {
    const { p, at } = await mount({ span: { type: "interval", value, min, max, step } }, width);
    try {
      const name = `${JSON.stringify(value)} over ${min}–${max} by ${step}`,
        places = String(step).split(".")[1].length,
        round = (n) => +n.toFixed(places),
        wide = round(value[1] - value[0]),
        from = Math.round((((value[0] + value[1]) / 2 - min) / (max - min)) * width); // the middle of the band
      at("pointerdown", from);
      const seen = new Set();
      for (let x = -4; x <= width + 4; x++) {
        at("pointermove", x);
        const [lo, hi] = p.params.span;
        assert.equal(round(hi - lo), wide, `${name}: ${x - from}px along it is [${lo}, ${hi}]`);
        assert.deepEqual([round(lo), round(hi)], [lo, hi], `${name}: both ends on the grid at ${x}px`);
        assert.ok(lo >= min && hi <= max, `${name}: inside the bounds at ${x}px`);
        seen.add(lo);
      }
      assert.ok(seen.has(min), `${name}: it reached the bottom bound`);
      assert.equal(p.params.span[1], max, `${name}: and ends at the top one`);
      assert.equal(seen.size, Math.round((max - min - wide) / step) + 1, `${name}: by way of every step between`);
      at("pointerup", width + 4);
    } finally {
      p.destroy();
    }
  }
});

// A press on an end or in the band waits for the pointer, and only sideways travel is a move. A wobble up or down as
// the button goes down used to run the ends through the grid: a default written between steps snapped to it, the
// listener fired, and the row showed a change nobody made.
test("a press on an end or the band that only wobbles up and down moves nothing and snaps no off-grid default", async () => {
  const { p, at } = await mount({ span: [[20.5, 80.5], 0, 100, 1] });
  try {
    let heard = 0;
    p.on(() => heard++);
    for (const [where, x] of [
      ["the low end", 22],
      ["the high end", 79],
      ["the band", 50],
    ]) {
      at("pointerdown", x);
      at("pointermove", x, 11);
      at("pointermove", x, 4);
      at("pointerup", x, 4);
      assert.deepEqual(p.params.span, [20.5, 80.5], `${where}: as written`);
    }
    assert.equal(heard, 0, "no listener heard a thing");
    assert.deepEqual(p.changes(), {}, "and nothing differs from the default");
    // sideways it is a drag, from the first pixel, and that one lands on the grid
    at("pointerdown", 22);
    at("pointermove", 22, 14);
    at("pointermove", 23, 14);
    assert.deepEqual(p.params.span, [22, 80.5], "the end took the pixel, and the grid");
    at("pointerup", 23, 14);
    at("pointerdown", 50);
    at("pointermove", 50, 3);
    at("pointermove", 51, 3);
    assert.deepEqual(p.params.span, [23, 82], "the band too, its width the grid's");
    at("pointerup", 51, 3);
  } finally {
    p.destroy();
  }
});

// Ends written between steps: the band takes the width the grid gives them (each end rounded, 59, 60 or 61 here) on
// its first sideways pixel, keeps it, and still reaches both bounds. Its travel is held by that width, not by where
// the written high end sat: stopped there, a band the rounding narrowed came up a step short of the top.
test("a band whose ends are written off the grid takes the grid's width, keeps it, and still reaches both bounds", async () => {
  for (const [value, wide] of [
    [[20.6, 80.4], 59],
    [[20.4, 80.6], 61],
    [[20.5, 80.5], 60],
  ]) {
    const { p, at } = await mount({ span: [value, 0, 100, 1] }, 260);
    try {
      at("pointerdown", 130);
      for (let x = 131; x <= 264; x++) {
        at("pointermove", x);
        const [lo, hi] = p.params.span;
        assert.equal(hi - lo, wide, `${JSON.stringify(value)}: [${lo}, ${hi}] at ${x}px`);
      }
      assert.deepEqual(p.params.span, [100 - wide, 100], `${JSON.stringify(value)}: at the top bound`);
      at("pointermove", -4);
      assert.deepEqual(p.params.span, [0, wide], `${JSON.stringify(value)}: and at the bottom one`);
      at("pointerup", -4);
    } finally {
      p.destroy();
    }
  }
});

// A press dead on an end, the pointer's value the end's own, is a press on that end like one a few pixels off it: it
// waits for sideways travel. Told from a press beside the band by its distance to the end, which is 0 here, it landed
// at once, and an end written between steps went to the grid under a click that moved nothing.
test("a press dead on an end written off the grid waits for the pointer like any press on an end", async () => {
  const { p, at } = await mount({ span: [[20.5, 80.5], 0, 100, 1] }, 200); // 2px a unit: 20.5 is 41px in, 80.5 is 161
  try {
    let heard = 0;
    p.on(() => heard++);
    for (const x of [41, 161]) {
      at("pointerdown", x);
      at("pointermove", x, 12);
      at("pointerup", x, 12);
    }
    assert.deepEqual(p.params.span, [20.5, 80.5], "as written");
    assert.equal(heard, 0, "and no listener heard a thing");
    assert.deepEqual(p.changes(), {});
    at("pointerdown", 41);
    at("pointermove", 45);
    assert.deepEqual(p.params.span, [23, 80.5], "sideways it drags, from where the end was, onto the grid");
    at("pointerup", 45);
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
