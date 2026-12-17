/* A gradient's angle field, in the color pane: degrees in [0, 360), 0 up and clockwise as CSS counts them. A number
 * field like the pane's others, with the one difference that it wraps round the turn: typed, stepped or scrubbed. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, ptr, key } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const mount = async () => {
  const p = tweaks("A", { g: "linear-gradient(35deg, #000, #fff)" });
  document.body.append(p.el);
  await p.ready;
  const field = p.el.querySelector(".twk-gradient-geom > *");
  const turn = () => +/ (\d+(?:\.\d+)?)deg,/.exec(p.params.g)[1];
  return { p, field, turn, input: field.querySelector("input") };
};

test("the field shows the gradient's angle, and a gradient written in follows", async () => {
  const { p, field, input, turn } = await mount();
  try {
    assert.equal(turn(), 35);
    assert.equal(input.value, "35");
    assert.equal(input.getAttribute("aria-label"), "Angle (°)");
    assert.ok(field.querySelector(".twk-num-wrap"), "it scrubs by its box, as every number field does");
    p.set("g", "linear-gradient(-1deg, #000, #fff)");
    assert.equal(turn(), 359, "an angle is one turn's");
    assert.equal(input.value, "359");
    p.set("g", "conic-gradient(from 370deg, #000, #fff)");
    assert.equal(input.value, "10");
  } finally {
    p.destroy();
  }
});

test("typing, the arrow keys and the scrub wrap round the turn", async () => {
  const { p, field, input, turn } = await mount();
  try {
    key(input, { key: "ArrowUp" });
    assert.equal(turn(), 36);
    key(input, { key: "ArrowUp", shiftKey: true });
    assert.equal(turn(), 46, "Shift is ten steps, as in any number field");
    input.value = "0";
    input.dispatchEvent(new window.Event("change"));
    key(input, { key: "ArrowDown" });
    assert.equal(turn(), 359, "below 0 is the top of the turn");
    key(input, { key: "ArrowUp", shiftKey: true });
    assert.equal(turn(), 9, "and back over it");
    input.value = "400";
    input.dispatchEvent(new window.Event("change"));
    assert.equal(turn(), 40);
    assert.equal(input.value, "40");
    const heard = [];
    p.on((v) => heard.push(v.g));
    const grip = field.querySelector(".twk-num-wrap"); // the number's box
    grip.dispatchEvent(ptr("pointerdown", { clientX: 100, clientY: 10 }));
    grip.dispatchEvent(ptr("pointermove", { clientX: 55, clientY: 10 })); // 45 steps down from 40
    assert.equal(turn(), 355, "a scrub goes through 0 without stopping");
    grip.dispatchEvent(ptr("pointermove", { clientX: 50, clientY: 10 }));
    assert.equal(turn(), 350);
    key(document, { key: "Escape" });
    assert.equal(turn(), 40, "Escape puts it back");
    assert.match(heard.at(-1), / 40deg,/);
  } finally {
    p.destroy();
  }
});
