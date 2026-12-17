/* A gradient stop is a slider over the span between its neighbours: its ARIA bounds are theirs, its keys keep to them,
 * and the handles sit in the DOM in their order along the bar, so Tab runs left to right. A drag may still carry a
 * stop past a neighbour; on release the order catches up, and the dragged stop keeps focus. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, key, ptr, wait } from "./_helpers.mjs";
import { bundle } from "./_bundle.mjs";

const { tweaks } = await loadSingle();
const { parseGradient } = await bundle("src/tweaks/gradient-css.ts");

const ramp = (css) => {
  const p = tweaks("G", { g: css });
  document.body.append(p.el);
  const rail = p.el.querySelector(".twk-gradient-rail");
  rail.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, bottom: 28, right: 100, height: 28, x: 0, y: 0 });
  const handles = () => [...p.el.querySelectorAll(".twk-gradient-stop")];
  const aria = (h) => ["valuemin", "valuenow", "valuemax", "valuetext"].map((k) => h.getAttribute(`aria-${k}`));
  return { p, handles, aria, pos: () => parseGradient(p.params.g).stops.map((s) => s.pos) };
};
const three = "linear-gradient(90deg, #00ff00 10%, #0000ff 50%, #ff0000 80%)";

test("each stop is a slider whose bounds are its neighbours, in order along the bar", () => {
  const r = ramp(three);
  try {
    const hs = r.handles();
    assert.ok(hs.every((h) => h.getAttribute("role") === "slider" && h.tabIndex === 0));
    assert.deepEqual(hs.map(r.aria), [
      ["0", "10", "50", "10%"],
      ["10", "50", "80", "50%"],
      ["50", "80", "100", "80%"],
    ]);
  } finally {
    r.p.destroy();
  }
});

test("a stop's keys keep to its span: arrows by 1%, Shift by 10%, Home and End meet the neighbours", () => {
  const r = ramp(three);
  try {
    const mid = r.handles()[1];
    mid.focus();
    key(mid, { key: "ArrowRight" });
    assert.deepEqual(r.pos(), [0.1, 0.51, 0.8]);
    key(mid, { key: "ArrowUp", shiftKey: true });
    assert.deepEqual(r.pos(), [0.1, 0.61, 0.8]);
    key(mid, { key: "PageUp" });
    key(mid, { key: "PageUp" });
    assert.deepEqual(r.pos(), [0.1, 0.8, 0.8], "held at the next stop, not past it");
    assert.deepEqual(r.aria(r.handles()[2]), ["80", "80", "100", "80%"], "the neighbour's span follows");
    key(mid, { key: "Home" });
    assert.deepEqual(r.pos(), [0.1, 0.1, 0.8]);
    key(mid, { key: "End" });
    assert.deepEqual(r.pos(), [0.1, 0.8, 0.8]);
    key(r.handles()[0], { key: "Home" });
    assert.equal(r.pos()[0], 0, "the first stop's span starts at the bar's start");
  } finally {
    r.p.destroy();
  }
});

test("an added stop takes its place in the order", () => {
  const r = ramp(three);
  try {
    r.handles()[0].focus();
    r.p.el.querySelector(".twk-gradient-add").click(); // midway toward the next stop: 0.3
    const at = r.handles().map((h) => +h.getAttribute("aria-valuenow"));
    assert.deepEqual(at, [10, 30, 50, 80], "the handles run left to right");
  } finally {
    r.p.destroy();
  }
});

test("a drag past a neighbour reorders the handles on release and keeps focus on the dragged one", () => {
  const r = ramp(three);
  try {
    const first = r.handles()[0];
    first.dispatchEvent(ptr("pointerdown", { clientX: 10, clientY: 14 }));
    first.dispatchEvent(ptr("pointermove", { clientX: 65, clientY: 14 }));
    assert.deepEqual(r.pos(), [0.5, 0.65, 0.8], "free to cross while dragging");
    first.dispatchEvent(ptr("pointerup", { clientX: 65, clientY: 14, buttons: 0 }));
    const hs = r.handles();
    assert.deepEqual(
      hs.map((h) => h.getAttribute("aria-valuenow")),
      ["50", "65", "80"],
    );
    assert.equal(hs[1], first, "the dragged handle moved to its new place");
    assert.equal(document.activeElement, first, "and kept focus");
    assert.deepEqual(r.aria(first), ["50", "65", "80", "65%"]);
  } finally {
    r.p.destroy();
  }
});

// End carries a stop to its neighbour, and the two then share a place: a hard edge, the stop on its near side. The
// plus adds one "after the selected one", midway to the next, which is that same place. It goes on the near side with
// the stop it follows, between the two it was mixed from; added past the neighbour instead, as it once was, it
// recolored everything beyond the edge.
test("a stop added after one that met its neighbour stays on that stop's side of the edge", () => {
  const r = ramp(three);
  try {
    const mid = r.handles()[1];
    mid.focus();
    key(mid, { key: "End" });
    assert.deepEqual(r.pos(), [0.1, 0.8, 0.8]);
    r.p.el.querySelector(".twk-gradient-add").click();
    const stops = parseGradient(r.p.params.g).stops;
    assert.deepEqual(r.pos(), [0.1, 0.8, 0.8, 0.8]);
    assert.equal(stops[3].color, "#ff0000", "the ramp still ends on the red past the edge");
    assert.equal(stops[2].color, "#0000ff", "with the blue that met it before it");
    assert.match(stops[1].color, /^oklch\(/, "and the new stop before them both");
    const hs = r.handles();
    assert.deepEqual(
      hs.map((h) => h.style.getPropertyValue("--stop")),
      stops.map((s) => s.color),
      "the handles in the stops' order",
    );
    assert.equal(hs[1].dataset.sel, "true", "the new stop selected");
    assert.deepEqual(r.aria(hs[1]), ["10", "80", "80", "80%"], "its span from the stop before to the edge");
    // its keys keep to that span: a step left, and the edge stays an edge
    hs[1].focus();
    key(hs[1], { key: "ArrowLeft" });
    assert.deepEqual(r.pos(), [0.1, 0.79, 0.8, 0.8]);
  } finally {
    r.p.destroy();
  }
});

// A stop's drag can outlive what it moves: Solid picked with it held (a second finger, or the keyboard), or the handles
// rebuilt under it (Delete on another stop, a set() from code). From then on it moves nothing and drops nothing.
const opened = async (css) => {
  const p = tweaks("G", { g: css });
  document.body.append(p.el);
  await p.ready;
  p.el.querySelector(".twk-color .twk-trigger").click();
  await wait(40);
  const pop = document.querySelector(".twk-color-pop.is-open"),
    rail = pop.querySelector(".twk-gradient-rail");
  rail.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, bottom: 28, right: 100, height: 28, x: 0, y: 0 });
  const seg = (v) => [...pop.querySelectorAll(".twk-seg-btn")].find((b) => b.dataset.value === v);
  return { p, pop, seg, handles: () => [...pop.querySelectorAll(".twk-gradient-stop")] };
};

test("a stop dragged off the bar while Solid is picked is kept, and so is the gradient", async () => {
  const { p, pop, seg, handles } = await opened(three);
  try {
    const mid = handles()[1];
    mid.dispatchEvent(ptr("pointerdown", { clientX: 50, clientY: 14 }));
    mid.dispatchEvent(ptr("pointermove", { clientX: 50, clientY: 120 }));
    assert.equal(mid.dataset.removing, "true");
    seg("solid").click();
    const solid = p.params.g;
    mid.dispatchEvent(ptr("pointermove", { clientX: 70, clientY: 130 }));
    mid.dispatchEvent(ptr("pointerup", { clientX: 70, clientY: 130, buttons: 0 }));
    assert.equal(p.params.g, solid, "the release dropped no stop and re-pointed nothing");
    seg("linear").click();
    assert.equal(parseGradient(p.params.g).stops.length, 3, "the kept gradient comes back whole");
    seg("solid").click();
    pop.querySelector(".twk-gradient-del").click(); // hidden while Solid shows: a click from code
    assert.equal(p.params.g, solid, "nor does a delete");
  } finally {
    p.destroy();
  }
});

test("a stop's drag whose handles are rebuilt under it ends cleanly on release", async () => {
  const { p, handles } = await opened(three),
    errors = [],
    onError = (e) => errors.push(e.error?.name);
  window.addEventListener("error", onError);
  try {
    const last = handles()[2];
    last.dispatchEvent(ptr("pointerdown", { clientX: 80, clientY: 14 }));
    last.dispatchEvent(ptr("pointermove", { clientX: 70, clientY: 14 }));
    handles()[0].focus();
    key(handles()[0], { key: "Delete" }); // the mouse still held
    const after = p.params.g;
    last.dispatchEvent(ptr("pointermove", { clientX: 20, clientY: 14 }));
    document.dispatchEvent(ptr("pointerup", { clientX: 20, clientY: 14, buttons: 0 }));
    assert.deepEqual(errors, [], "nothing thrown");
    assert.equal(p.params.g, after, "the old handle moved nothing");
    assert.deepEqual(r2(handles()), [50, 70]);
  } finally {
    window.removeEventListener("error", onError);
    p.destroy();
  }
});
const r2 = (hs) => hs.map((h) => +h.getAttribute("aria-valuenow"));
