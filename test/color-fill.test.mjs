/* One color control: a color, or a gradient made from it. The pane's switch picks Solid or a kind of gradient; the
 * value is a CSS string either way. A gradient is made from the color it's asked of, kept while one color shows, and
 * made afresh only when the color has changed since. `gradient: false` keeps a row to one color. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import "./_setup-dom.mjs";
import { loadSingle, warnings, wait } from "./_helpers.mjs";
import { bundle } from "./_bundle.mjs";

const { tweaks, enhance } = await loadSingle();
const { parseGradient } = await bundle("src/tweaks/gradient-css.ts");
const css = fs.readFileSync(new URL("../src/tweaks.css", import.meta.url), "utf8");

const mount = async (schema) => {
  const p = tweaks("C", schema);
  document.body.append(p.el);
  await p.ready;
  const row = (i = 0) => p.el.querySelectorAll(".twk-color")[i];
  const pick = (name, i = 0) =>
    [...row(i).querySelectorAll(".twk-seg-btn")].find((b) => b.textContent === name).click();
  const type = (input, text) => {
    input.value = text;
    input.dispatchEvent(new window.Event("change"));
  };
  return { p, row, pick, type };
};

test("a color becomes a gradient from itself to clear, and the switch back leaves the color", async () => {
  const { p, row, pick } = await mount({ bg: "#7C5CFF" });
  try {
    const heard = [];
    p.on((v, k) => heard.push([k, v.bg]));
    assert.deepEqual(
      [...row().querySelectorAll(".twk-seg-btn")].map((b) => b.textContent),
      ["Solid", "Linear", "Radial", "Angular"],
    );
    assert.equal(row().querySelector(".twk-gradient-bar-row").hidden, true, "no stop bar while one color shows");
    pick("Linear");
    const g = parseGradient(p.params.bg);
    assert.equal(g.kind, "linear");
    assert.deepEqual(g.stops, [
      { color: "#7C5CFF", pos: 0 },
      { color: "#7C5CFF00", pos: 1 },
    ]);
    assert.equal(heard.length, 1, "one change");
    assert.equal(heard[0][0], "bg");
    assert.equal(
      row().querySelector(".twk-trigger .twk-trigger-value").textContent,
      "Linear",
      "the row names the kind",
    );
    assert.equal(row().querySelector(".twk-color-text").hidden, true, "and is one target: a gradient has no field");
    assert.equal(row().querySelector(".twk-gradient-bar-row").hidden, false);
    pick("Angular");
    assert.match(p.params.bg, /^conic-gradient\(/, "another kind keeps the stops");
    assert.deepEqual(parseGradient(p.params.bg).stops, g.stops);
    pick("Solid");
    assert.equal(p.params.bg, "#7C5CFF", "the selected stop's color, as it was written");
  } finally {
    p.destroy();
  }
});

test("the gradient comes back as it was left, and is made afresh once the color has changed", async () => {
  const { p, row, pick, type } = await mount({ bg: "#7C5CFF" });
  try {
    pick("Linear");
    type(row().querySelector(".twk-gradient-geom input"), "45");
    row().querySelector(".twk-gradient-add").click();
    const left = p.params.bg;
    assert.equal(parseGradient(left).stops.length, 3);
    assert.equal(parseGradient(left).angle, 45);
    pick("Solid");
    pick("Linear");
    assert.equal(p.params.bg, left, "three stops at 45°, as left");
    pick("Solid");
    p.set("bg", "#ff0000");
    pick("Linear");
    assert.deepEqual(
      parseGradient(p.params.bg).stops.map((s) => s.color),
      ["#ff0000", "#ff000000"],
      "from the new color",
    );
  } finally {
    p.destroy();
  }
});

test("gradient: false is one color: no switch, and a gradient written to it is refused", async () => {
  const { p, row } = await mount({ ink: { type: "color", value: "#FFFFFF", gradient: false } });
  try {
    assert.equal(row().querySelectorAll(".twk-seg-btn").length, 0);
    const said = await warnings(() => p.set("ink", "linear-gradient(red, blue)"));
    assert.equal(p.params.ink, "#FFFFFF");
    assert.equal(said.length, 1);
    p.set("ink", "#000000");
    assert.equal(p.params.ink, "#000000");
  } finally {
    p.destroy();
  }
});

test("a set() takes either: a color onto a gradient, a gradient onto a color", async () => {
  const { p, row } = await mount({ bg: "linear-gradient(90deg, #ff0000, #0000ff)" });
  try {
    p.set("bg", "#00ff00");
    assert.equal(p.params.bg, "#00ff00");
    assert.equal(row().querySelector(".twk-gradient-bar-row").hidden, true);
    p.set("bg", "radial-gradient(#000000, #ffffff)");
    assert.equal(parseGradient(p.params.bg).kind, "radial");
    assert.equal(row().querySelector(".twk-gradient-bar-row").hidden, false);
    const said = await warnings(() => p.set("bg", "linear-gradient(90deg, url(x), #000000)"));
    assert.equal(parseGradient(p.params.bg).kind, "radial", "a gradient that can't be read is refused whole");
    assert.equal(said.length, 1);
  } finally {
    p.destroy();
  }
});

test("the row's value is a text field: a color typed in is taken, and the swatch's button opens the pane", async () => {
  const { p, row, type } = await mount({ bg: "#7C5CFF", ink: { type: "color", value: "#FFFFFF", gradient: false } });
  try {
    const text = row().querySelector(".twk-color-text"),
      trigger = row().querySelector(".twk-trigger");
    assert.equal(text.value, "#7C5CFF");
    assert.equal(text.getAttribute("aria-label"), "Bg (CSS)");
    assert.ok(!trigger.contains(text), "a field beside the button, not in it");
    assert.ok(trigger.querySelector(".twk-color-swatch"), "the swatch is the button's");
    const heard = [];
    p.on((v, k) => heard.push([k, v.bg, v.ink]));
    type(text, "ff8800");
    assert.equal(p.params.bg, "#ff8800", "hex digits alone are a hex color");
    text.dispatchEvent(new window.Event("blur"));
    assert.equal(text.value, "#FF8800", "and the row reads it back as its readout");
    type(text, "oklch(0.7 0.1 200)");
    assert.equal(p.params.bg, "oklch(0.7 0.1 200)");
    type(text, "nope");
    assert.equal(p.params.bg, "oklch(0.7 0.1 200)", "text that is no color is dropped");
    text.dispatchEvent(new window.Event("blur"));
    assert.notEqual(text.value, "nope");
    assert.equal(heard.length, 2);
    type(text, "linear-gradient(45deg, #111111, #eeeeee)");
    assert.equal(p.params.bg, "linear-gradient(in srgb 45deg, #111111 0%, #eeeeee 100%)", "or a gradient");
    text.dispatchEvent(new window.Event("blur"));
    const kind = trigger.querySelector(".twk-trigger-value");
    assert.deepEqual(
      [text.hidden, kind.hidden, kind.textContent],
      [true, false, "Linear"],
      "whose row is the button alone",
    );
    p.set("bg", "#112233");
    assert.deepEqual(
      [text.hidden, kind.hidden, text.value],
      [false, true, "#112233"],
      "one color again, the field is back",
    );
    const ink = row(1).querySelector(".twk-color-text");
    type(ink, "linear-gradient(45deg, #111111, #eeeeee)");
    assert.equal(p.params.ink, "#FFFFFF", "a row of one color takes no gradient");
    assert.equal(row().classList.contains("is-open"), false);
    trigger.click();
    assert.equal(row().classList.contains("is-open"), true);
  } finally {
    p.destroy();
  }
});

test("the remove button takes the selected stop, down to two", async () => {
  const { p, row } = await mount({ sky: "linear-gradient(90deg, #ff0000 10%, #00ff00 50%, #0000ff 80%)" });
  try {
    const del = row().querySelector(".twk-gradient-del");
    assert.equal(del.getAttribute("aria-label"), "Remove the selected stop");
    assert.equal(del.disabled, false);
    const add = row().querySelector(".twk-gradient-add"),
      bar = row().querySelector(".twk-gradient-bar");
    assert.deepEqual([...bar.parentNode.children], [bar, del, add], "the plus ends the row, so it never moves");
    row().querySelectorAll(".twk-gradient-stop")[1].dispatchEvent(new window.Event("focus"));
    del.click();
    const colors = () => parseGradient(p.params.sky).stops.map((s) => s.color);
    assert.equal(colors().length, 2);
    assert.equal(del.disabled, true, "a gradient keeps two");
    // at two it stays where it is, dimmed as any tool that can't act: nothing in the row moves when a stop goes
    assert.ok(!css.includes(".twk-gradient-del"), "the minus has no rule of its own to fold or hide it");
    assert.match(css, /\.twk-gradient-tool:disabled \{ opacity: 0\.35; cursor: default; pointer-events: none; \}/);
    del.click();
    assert.equal(colors().length, 2);
    row().querySelector(".twk-gradient-add").click();
    assert.equal(del.disabled, false, "and a third can go again");
    assert.equal(colors().length, 3);
  } finally {
    p.destroy();
  }
});

test("flip turns a gradient end for end, its easing with it, and back", async () => {
  const { p, row } = await mount({ sky: "linear-gradient(90deg, #ff0000 10%, #00ff00 50%, #0000ff 80%)" });
  try {
    const flip = row().querySelector(".twk-gradient-flip"),
      ease = row().querySelector(".twk-gradient-ease");
    assert.equal(flip.getAttribute("aria-label"), "Flip the gradient");
    assert.equal(flip.parentNode.firstChild, row().querySelector(".twk-gradient-geom"), "beside the fields");
    const stops = () => parseGradient(p.params.sky).stops.map((s) => `${s.color} ${Math.round(s.pos * 100)}`);
    const selected = () => row().querySelector('.twk-gradient-stop[data-sel="true"]').style.getPropertyValue("--stop");
    assert.equal(selected(), "#ff0000");
    flip.click();
    assert.deepEqual(stops(), ["#0000ff 20", "#00ff00 50", "#ff0000 90"], "each stop as far from the other end");
    assert.equal(selected(), "#ff0000", "the selected stop stays selected");
    assert.equal(row().querySelectorAll(".twk-gradient-stop")[2].style.left, "90%", "and its handle goes with it");
    const flipped = p.params.sky;
    flip.click();
    assert.deepEqual(stops(), ["#ff0000 10", "#00ff00 50", "#0000ff 80"]);
    flip.click();
    assert.equal(p.params.sky, flipped, "two flips are none");
    // an easing that leans one way leans the other, so the ramp is its own mirror
    ease.value = "ease-in";
    ease.dispatchEvent(new window.Event("change"));
    flip.click();
    assert.equal(ease.value, "ease-out");
    assert.equal(parseGradient(p.params.sky).easing, "ease-out");
    flip.click();
    assert.equal(ease.value, "ease-in");
  } finally {
    p.destroy();
  }
});

test("randomize draws a color in its notation and leaves a gradient as it is", async () => {
  const { p } = await mount({ tint: "#7c5cff", sky: "linear-gradient(90deg, #ff0000, #0000ff)" });
  try {
    const sky = p.params.sky;
    p.randomize();
    assert.match(p.params.tint, /^#[0-9a-f]{6}$/);
    assert.equal(p.params.sky, sky);
  } finally {
    p.destroy();
  }
});

test("the picker's own type is not one to write, in a schema or in markup", async () => {
  const said = await warnings(async () => {
    const p = tweaks("C", { a: { type: "colorpicker", value: "#ffffff" }, b: { type: "gradient", value: "#ffffff" } });
    await p.ready;
    assert.deepEqual(Object.keys(p.params), []);
    p.destroy();
  });
  assert.equal(said.length, 2);
  assert.match(said[0], /"colorpicker" isn't a control type/);
  assert.doesNotMatch(said[0], /colorpicker,/, "nor is it listed among them");
  assert.match(said[1], /color/, "a gradient is a color now, and the warning says so");
});

test('markup: a color host takes data-gradient="false"', async () => {
  const host = document.createElement("div");
  host.innerHTML =
    `<div data-twk="color" data-key="a" data-value="#ff0000" data-gradient="false"></div>` +
    `<div data-twk="color" data-key="b" data-value="#ff0000"></div>` +
    `<div data-twk="color" data-key="c" data-value="linear-gradient(90deg, #ff0000, #0000ff)"></div>`;
  document.body.append(host);
  try {
    enhance(host);
    await wait(30);
    const [a, b, c] = host.children;
    assert.equal(a.querySelectorAll(".twk-seg-btn").length, 0);
    assert.equal(b.querySelectorAll(".twk-seg-btn").length, 4);
    assert.equal(c.querySelectorAll(".twk-gradient-stop").length, 2);
  } finally {
    host.remove();
  }
});

test("the picker alone loads without the gradient editor", () => {
  const dir = new URL("../dist/tweaks/", import.meta.url);
  const names = fs.readdirSync(dir);
  const engine = names.find((n) => /^color-.*\.js$/.test(n)),
    control = names.find((n) => /^gradient-.*\.js$/.test(n));
  assert.ok(engine && control, "the engine and the control are chunks of their own");
  assert.doesNotMatch(fs.readFileSync(new URL(engine, dir), "utf8"), /from\s*"\.\/gradient-/);
});
