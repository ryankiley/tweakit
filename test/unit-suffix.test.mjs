/* `unit` on sliders and number fields — a display-only suffix ("24 px", "300 ms") on the
 * readout, the field and the accessible value; the param stays the bare number. Runs
 * against the built single-file bundle under jsdom. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, mounter } from "./_helpers.mjs";

const { tweaks, enhance } = await loadSingle();
const mount = mounter(tweaks, "U");

test("slider: the readout and aria-valuetext carry the unit; the param, the inline editor and the emitted value do not", async () => {
  const p = await mount({
    blur: { type: "slider", value: 24, min: 0, max: 100, step: 1, unit: "px" },
    plain: [3, 0, 10, 1],
  });
  const track = p.el.querySelector(".twk-slider"),
    readout = track.querySelector(".twk-slider-value");
  assert.equal(readout.textContent, "24 px");
  assert.equal(readout.querySelector(".twk-slider-unit").textContent, " px", "the unit is its own muted span");
  assert.equal(track.getAttribute("aria-valuetext"), "24 px");
  assert.equal(track.getAttribute("aria-valuenow"), "24", "the numeric value stays bare");
  assert.equal(p.params.blur, 24);
  p.set("blur", 31);
  assert.equal(readout.textContent, "31 px", "follows a set()");
  const plain = p.el.querySelectorAll(".twk-slider")[1];
  assert.equal(plain.querySelector(".twk-slider-value").textContent, "3", "no unit, no suffix, no stray space");
  assert.equal(plain.getAttribute("aria-valuetext"), "3");
  p.destroy();
});

// The editor once dropped the unit and opened at the readout's width, leaving the unit's room empty beside the figures.
test("slider: the inline editor keeps the unit as a suffix the text can't reach, and takes it away on close", async () => {
  const p = await mount({
    blur: { type: "slider", value: 24, min: 0, max: 100, step: 1, unit: "px" },
    plain: [3, 0, 10, 1],
  });
  const [blur, plain] = p.el.querySelectorAll(".twk-slider");
  blur.querySelector(".twk-slider-value").click();
  const input = blur.querySelector(".twk-slider-input"),
    suffix = blur.querySelector(".twk-slider-input + .twk-slider-unit");
  assert.equal(input.value, "24", "the field holds the number alone");
  assert.equal(suffix?.textContent, " px", "the unit reads after it, as on the readout");
  assert.equal(blur.querySelectorAll(".twk-slider-unit").length, 1, "the readout's own, lent to the field");
  input.value = "31";
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  assert.equal(p.params.blur, 31);
  assert.equal(blur.querySelector(".twk-slider-input + .twk-slider-unit"), null, "gone with the field");
  assert.equal(blur.querySelector(".twk-slider-value").textContent, "31 px", "back on the readout");
  plain.querySelector(".twk-slider-value").click();
  assert.equal(plain.querySelector(".twk-slider-input + .twk-slider-unit"), null, "no unit, no suffix");
  plain
    .querySelector(".twk-slider-input")
    .dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  p.destroy();
});

test("number: the field shows the unit and its accessible name names it; a bad unit is dropped", async () => {
  const p = await mount({
    delay: { type: "number", value: 300, unit: "ms" },
    odd: { type: "number", value: 1, unit: 42 },
    long: { type: "number", value: 1, unit: "  kilometers per hour  " },
  });
  const [delay, odd, long] = [...p.el.querySelectorAll(".twk-num-wrap")];
  assert.equal(delay.querySelector(".twk-num-unit").textContent, "ms");
  assert.equal(delay.querySelector(".twk-num").getAttribute("aria-label"), "Delay (ms)");
  assert.equal(p.params.delay, 300);
  assert.equal(odd.querySelector(".twk-num-unit"), null, "a non-string unit is ignored");
  assert.equal(long.querySelector(".twk-num-unit").textContent, "kilometers p", "trimmed and capped at 12 characters");
  p.destroy();
});

test("markup: data-unit on a slider and a number", async () => {
  const holder = document.createElement("div");
  holder.innerHTML = `<div data-twk="slider" data-label="Blur" data-value="24" data-min="0" data-max="100" data-unit="px"></div><div data-twk="number" data-label="Delay" data-value="300" data-unit="ms"></div>`;
  document.body.append(holder);
  await enhance(holder);
  assert.equal(holder.querySelector(".twk-slider-value").textContent, "24 px");
  assert.equal(holder.querySelector(".twk-num-unit").textContent, "ms");
  holder.remove();
});

test("%, ° and × close up against the number; other units take a space", async () => {
  const p = tweaks("U", {
    a: { type: "slider", value: 50, min: 0, max: 100, unit: "%" },
    b: { type: "slider", value: 90, min: 0, max: 360, unit: "°" },
    c: { type: "slider", value: 24, min: 0, max: 60, unit: "px" },
    d: { type: "slider", value: 1.5, min: 0, max: 3, step: 0.1, unit: "×" },
  });
  document.body.append(p.el);
  await p.ready;
  const vals = [...p.el.querySelectorAll(".twk-slider-value")].map((e) => e.textContent),
    texts = [...p.el.querySelectorAll('[role="slider"]')].map((e) => e.getAttribute("aria-valuetext"));
  assert.deepEqual(vals, ["50%", "90°", "24 px", "1.5×"]);
  assert.deepEqual(texts, ["50%", "90°", "24 px", "1.5×"]);
  p.destroy();
});
