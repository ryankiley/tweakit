/* A point's `linked`: a link beside its fields, and while it is closed the components keep their proportion, whichever
 * one is edited and on the pad. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, ptr, key, distCss } from "./_helpers.mjs";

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

test("the link is one icon for both states: a bar joins its hooks, or marks part them, by the pressed state", async () => {
  const { p, link } = await mount({ value: { x: 2, y: 1 }, linked: false });
  const paths = () => [...link.querySelectorAll("path")].map((n) => n.getAttribute("class") || "hooks");
  assert.deepEqual(paths(), ["hooks", "twk-link-bar", "twk-link-marks"]);
  const svg = link.querySelector("svg");
  assert.equal(link.getAttribute("aria-pressed"), "false");
  link.click();
  assert.equal(link.getAttribute("aria-pressed"), "true");
  assert.equal(link.querySelector("svg"), svg, "the icon stays in place, so its parts can move between states");
  assert.equal(link.getAttribute("aria-label"), "Keep proportions", "a pressed button keeps one name");
  // The stylesheet shows one part per state, and moves between them.
  const css = distCss();
  assert.match(css, /\.twk-point-link\[aria-pressed=true\] \.twk-link-marks\{opacity:0/);
  assert.match(css, /\.twk-point-link\[aria-pressed=false\] \.twk-link-bar\{opacity:0/);
  assert.match(css, /\.twk-point-link path\{[^}]*transition:/);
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

// A field's scrub that's taken back puts back every component, not that field alone: while linked the rest would follow
// it home by the proportion, and off the proportion's line (a 0 among them links 1:1) that isn't where they were, so
// 0, 10 came back 0, 0 and stayed a change.
test("a field's scrub taken back, by Escape or a pointercancel, puts every component back as the press found it", async () => {
  const takeBack = {
    Escape: () => key(document.body, { key: "Escape" }),
    pointercancel: (grab) => grab.dispatchEvent(ptr("pointercancel", { clientX: 105, clientY: 10, buttons: 0 })),
  };
  for (const [how, cancel] of Object.entries(takeBack)) {
    const { p, root } = await mount({ value: { x: 0, y: 10 }, linked: true });
    const heard = [];
    p.on((v) => heard.push({ ...v.scale }));
    const read = () => [...root.querySelectorAll(".twk-fields .twk-num")].map((i) => i.value),
      was = read();
    const grab = root.querySelector(".twk-fields .twk-num-grab"); // x's
    grab.dispatchEvent(ptr("pointerdown", { clientX: 100, clientY: 10 }));
    grab.dispatchEvent(ptr("pointermove", { clientX: 105, clientY: 10 }));
    assert.deepEqual(p.params.scale, { x: 0.05, y: 0.1 }, `${how}: the scrub moved both, 1:1 from the zero`);
    cancel(grab);
    assert.deepEqual(p.params.scale, { x: 0, y: 10 }, `${how}: both are back`);
    assert.deepEqual(heard.at(-1), { x: 0, y: 10 }, `${how}: and the listener heard them come back`);
    assert.deepEqual(p.changes(), {}, `${how}: so nothing differs from the default`);
    assert.deepEqual(read(), was, `${how}: and the fields read as they did`);
    p.destroy();
  }
});

// The same off the line by a write: set() is taken as given, a zero in it keeps the proportion from before, and the
// scrub's put-back must not run the other component through that proportion.
test("a scrub taken back after a set() that left a zero returns what was set", async () => {
  const { p, root } = await mount({ value: { x: 2, y: 1 }, linked: true });
  p.set("scale", { x: 0, y: 5 });
  const grab = root.querySelector(".twk-fields .twk-num-grab");
  grab.dispatchEvent(ptr("pointerdown", { clientX: 100, clientY: 10 }));
  grab.dispatchEvent(ptr("pointermove", { clientX: 104, clientY: 10 }));
  assert.notDeepEqual(p.params.scale, { x: 0, y: 5 });
  key(document.body, { key: "Escape" });
  assert.deepEqual(p.params.scale, { x: 0, y: 5 });
  p.destroy();
});

// Unlinked, a field's scrub moves that field alone, so taking it back puts back that field alone: a value another
// component took meanwhile (typed, or written by a host that mirrors or animates it) stands. Linked, that write was
// part of what the scrub's proportion moved, and goes back with the rest.
test("unlinked, a field's scrub taken back puts back that field alone, and a write to another meanwhile stands", async () => {
  for (const [linked, after] of [
    [false, { x: 3, y: 9 }],
    [true, { x: 3, y: 7 }],
  ]) {
    for (const write of ["typed", "set()"]) {
      const { p, root, type } = await mount({ value: { x: 3, y: 7 }, linked });
      const grab = root.querySelector(".twk-fields .twk-num-grab"); // x's
      grab.dispatchEvent(ptr("pointerdown", { clientX: 100, clientY: 10 }));
      grab.dispatchEvent(ptr("pointermove", { clientX: 105, clientY: 10 }));
      if (write === "typed") type(1, "9");
      else p.set("scale", { y: 9 });
      assert.equal(p.params.scale.y, 9);
      key(document.body, { key: "Escape" });
      assert.deepEqual(p.params.scale, after, `${linked ? "linked" : "unlinked"}, y ${write} mid-scrub`);
      p.destroy();
    }
  }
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
