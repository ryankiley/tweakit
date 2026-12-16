/* A point's `linked`: a link beside its fields, and while it is closed the components keep their proportion, whichever
 * one is edited and on the pad. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, ptr, key } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
const mount = async (point) => {
  const p = tweaks("P", { scale: { type: "point", ...point } });
  document.body.append(p.el);
  await p.ready;
  const root = p.el.querySelector(".twk-point");
  const inputs = [...root.querySelectorAll(".twk-fields .twk-num")];
  const type = (k, text) => {
    inputs[k].value = text;
    inputs[k].dispatchEvent(new Event("change", { bubbles: true }));
  };
  return { p, root, type, link: root.querySelector(".twk-point-link"), pad: root.querySelector(".twk-pad") };
};

test("the link is one glyph closed and another open: a bar joins its hooks, or marks part them", async () => {
  const { p, link } = await mount({ value: { x: 2, y: 1 }, linked: false });
  const glyph = () => link.querySelector("path").getAttribute("d");
  const open = glyph();
  assert.equal(link.getAttribute("aria-pressed"), "false");
  const bar = "M6.67 9.33l2.66-2.66";
  assert.ok(!open.includes(bar), "open, no bar");
  link.click();
  assert.equal(link.getAttribute("aria-pressed"), "true");
  assert.ok(glyph().endsWith(bar), "closed, the bar");
  assert.equal(glyph().slice(0, 40), open.slice(0, 40), "the hooks stay where they are");
  assert.equal(link.getAttribute("aria-label"), "Keep proportions", "a pressed button keeps one name");
  link.click();
  assert.equal(glyph(), open);
  p.destroy();
});

test("without `linked` a point has no link, and its fields move alone", async () => {
  const { p, type, link } = await mount({ value: { x: 2, y: 1 } });
  assert.equal(link, null);
  type(0, "4");
  assert.deepEqual(p.params.scale, { x: 4, y: 1 });
  p.destroy();
});

test("linked, an edit to one component scales the rest by the same factor, in one change", async () => {
  const { p, type, link } = await mount({ value: { x: 2, y: 1, z: 4 }, linked: true });
  assert.equal(link.getAttribute("aria-pressed"), "true");
  assert.equal(link.getAttribute("aria-label"), "Keep proportions");
  let emitted = 0;
  p.on(() => emitted++);
  type(0, "4");
  assert.deepEqual(p.params.scale, { x: 4, y: 2, z: 8 });
  assert.equal(emitted, 1);
  type(1, "0.5");
  assert.deepEqual(p.params.scale, { x: 1, y: 0.5, z: 2 });
  p.destroy();
});

test("the proportion outlives a trip through zero", async () => {
  const { p, type } = await mount({ value: { x: 2, y: 1 }, linked: true });
  type(0, "0");
  assert.deepEqual(p.params.scale, { x: 0, y: 0 });
  type(1, "3");
  assert.deepEqual(p.params.scale, { x: 6, y: 3 }, "still 2:1");
  p.destroy();
});

test("the link opens and closes: open, the fields move alone; closed again, it keeps the proportion they hold then", async () => {
  const { p, type, link } = await mount({ value: { x: 2, y: 1 }, linked: false });
  assert.equal(link.getAttribute("aria-pressed"), "false");
  type(0, "3");
  assert.deepEqual(p.params.scale, { x: 3, y: 1 });
  link.click();
  assert.equal(link.getAttribute("aria-pressed"), "true");
  type(1, "2");
  assert.deepEqual(p.params.scale, { x: 6, y: 2 }, "3:1, as they stood when it closed");
  link.click();
  type(0, "1");
  assert.deepEqual(p.params.scale, { x: 1, y: 2 });
  p.destroy();
});

test("a component with a zero when the link closes links 1:1", async () => {
  const { p, type } = await mount({ value: { x: 0, y: 0 }, linked: true });
  type(0, "5");
  assert.deepEqual(p.params.scale, { x: 5, y: 5 });
  p.destroy();
});

test("the factor stops where the first component meets its bound, so the proportion holds at the edge", async () => {
  const { p, type } = await mount({
    components: [
      { key: "x", value: 2, min: 0, max: 10, step: 1 },
      { key: "y", value: 1, min: 0, max: 3, step: 0.5 },
    ],
    linked: true,
  });
  type(0, "10");
  assert.deepEqual(p.params.scale, { x: 6, y: 3 }, "y tops out at 3, so x stops at 6");
  p.destroy();
});

test("set() is taken as given and becomes the proportion; reset restores the default one", async () => {
  const { p, type } = await mount({ value: { x: 2, y: 1 }, linked: true });
  p.set("scale", { x: 1, y: 4 });
  assert.deepEqual(p.params.scale, { x: 1, y: 4 });
  type(0, "2");
  assert.deepEqual(p.params.scale, { x: 2, y: 8 });
  p.reset();
  assert.deepEqual(p.params.scale, { x: 2, y: 1 });
  type(1, "2");
  assert.deepEqual(p.params.scale, { x: 4, y: 2 });
  p.destroy();
});

test("on the pad a linked point runs along its proportion's line, by the pointer and by the arrows", async () => {
  const { p, root, pad } = await mount({
    components: [
      { key: "x", value: 2, min: -10, max: 10, step: 1 },
      { key: "y", value: 2, min: -10, max: 10, step: 1 },
    ],
    linked: true,
  });
  root.querySelector(".twk-trigger").click();
  pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200 });
  // straight right of the origin, at x = 8: the nearest point of the 1:1 line is (4, 4)
  pad.dispatchEvent(ptr("pointerdown", { clientX: 180, clientY: 100 }));
  pad.dispatchEvent(ptr("pointerup", { clientX: 180, clientY: 100 }));
  assert.deepEqual(p.params.scale, { x: 4, y: 4 });
  key(pad, { key: "ArrowRight" });
  assert.deepEqual(p.params.scale, { x: 5, y: 5 });
  key(pad, { key: "ArrowDown" });
  assert.deepEqual(p.params.scale, { x: 4, y: 4 });
  p.destroy();
});

test("markup: data-linked puts the link on a point", async () => {
  const { enhance } = await loadSingle();
  const host = document.createElement("div");
  host.innerHTML = `<div data-twk="point" data-key="s" data-value="2,1" data-linked></div>`;
  document.body.append(host);
  enhance(host);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(host.querySelector(".twk-point-link")?.getAttribute("aria-pressed"), "true");
  host.remove();
});
