/* Copy and paste across every valued row type: a row copied from one folder pastes onto the same row in a folder with
 * the same keys and lands exactly; a whole folder does the same; and a value pasted onto a row of another type is
 * refused without moving anything. Drives the real pick (a press beside the row, the probe across the controls stubbed:
 * jsdom lays nothing out) and the real ⌘C / ⌘V with the browser's copy and paste events stood in for, on the
 * single-file bundle under jsdom. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, key, wait, pressBeside } from "./_helpers.mjs";

const { tweaks } = await loadSingle();
// One of each valued type, in two settings: the second differs in every value.
const all = (b) => ({
  slider: [b ? 7 : 5, 0, 10, 1],
  number: { type: "number", value: b ? 9 : 3, min: 0, max: 10 },
  toggle: !b,
  segmented: { type: "segmented", value: b ? "c" : "a", options: ["a", "b", "c"] },
  radiogrid: { type: "radiogrid", value: b ? "d" : "a", options: ["a", "b", "c", "d"], cols: 2 },
  list: { type: "list", value: b ? "c" : "a", options: ["a", "b", "c"] },
  text: b ? "bye" : "hello",
  multiline: { type: "text", value: b ? "x\ny" : "one\ntwo", rows: 3 },
  color: b ? "#00ff00" : "#7c5cff",
  // a color holding a gradient, and one kept to one color
  gradient: b ? "linear-gradient(90deg, #ff0000, #0000ff)" : "radial-gradient(at 30% 70%, #000000, #ffffff)",
  ink: { type: "color", value: b ? "#222222" : "#eeeeee", gradient: false },
  image: { type: "image", value: b ? "https://example.test/b.png" : "https://example.test/a.png" },
  pad: {
    type: "point",
    pad: true,
    components: [
      { key: "x", value: b ? 0.5 : 0, min: -1, max: 1 },
      { key: "y", value: b ? -0.5 : 0, min: -1, max: 1 },
    ],
  },
  fields: {
    type: "point",
    pad: false,
    components: [
      { key: "x", value: b ? 3 : 1 },
      { key: "y", value: b ? 4 : 2 },
    ],
  },
  interval: { type: "interval", value: b ? [1, 9] : [2, 8], min: 0, max: 10 },
  curve: { type: "cubicbezier", value: b ? [0.4, 0, 0.2, 1] : [0.25, 0.1, 0.25, 1] },
  spring: { type: "spring", stiffness: b ? 200 : 300, damping: b ? 20 : 26, mass: 1 },
  motion: { type: "motion", curve: b ? "linear" : "ease", duration: b ? 500 : 300 },
  shadow: {
    type: "shadow",
    value: { x: 0, y: b ? 8 : 4, blur: b ? 24 : 12, spread: 0, color: b ? "#112233" : "#000000" },
  },
  sides: { type: "sides", value: b ? [5, 6, 7, 8] : [1, 2, 3, 4] },
  plot: { type: "plot", expr: b ? "cos(x)" : "sin(x)", editable: true },
});
const KEYS = Object.keys(all(false));
const mount = async () => {
  const p = tweaks("Types", { A: all(false), B: all(true) });
  document.body.append(p.el);
  await p.ready;
  return p;
};
const rowOf = (p, folder, k) =>
  p.el.querySelectorAll(".twk-folder")[folder === "A" ? 0 : 1].querySelectorAll(".twk-folder-body > .twk-controls > *")[
    KEYS.indexOf(k)
  ];
// ⌘C / ⌘V, then what the browser does on the hidden field the keypress focused: copies its selection onto `board`, or
// pastes `board`. Returns how the picked band flashed for a paste: "ok", "failed" or "none".
let board = null;
const press = async (k) => {
  const band = document.querySelector(".is-picked");
  band?.classList.remove("is-pasted", "is-refused");
  key(document.body, { key: k, metaKey: true });
  const ta = document.activeElement;
  if (ta?.matches("textarea.twk-sr")) {
    const ev = new window.Event(k === "c" ? "copy" : "paste", { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "clipboardData", {
      value: {
        getData: () => board,
        setData: (t, v) => {
          board = v;
        },
      },
    });
    ta.dispatchEvent(ev);
  }
  await wait(10);
  // the band answers once the chunk lands (up to 2s on a loaded runner)
  for (let i = 0; k === "v" && band && i < 400 && !band.matches(".is-pasted, .is-refused"); i++) await wait(5);
  return band?.classList.contains("is-pasted") ? "ok" : band?.classList.contains("is-refused") ? "failed" : "none";
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

test("every type's row copies from one folder and pastes onto its twin, landing exactly", async () => {
  const p = await mount();
  for (const k of KEYS) {
    assert.ok(!same(p.params.A[k], p.params.B[k]), `${k}: the two settings differ to start with`);
    pressBeside(p, rowOf(p, "A", k));
    await press("c");
    pressBeside(p, rowOf(p, "B", k));
    assert.equal(await press("v"), "ok", `${k}: pasted`);
    assert.deepEqual(p.params.B[k], p.params.A[k], `${k}: landed exactly`);
  }
  p.destroy();
});

test("a whole folder of every type pastes onto its twin in one step", async () => {
  const p = await mount();
  pressBeside(p, p.el.querySelectorAll(".twk-folder-header")[0]);
  await press("c");
  pressBeside(p, p.el.querySelectorAll(".twk-folder-header")[1]);
  let notified = 0;
  p.on(() => notified++);
  assert.equal(await press("v"), "ok");
  assert.deepEqual([p.params.B, notified], [p.params.A, 1], "every type landed, in one notify");
  p.destroy();
});

test("a value pasted onto a row of another type is refused and moves nothing", async () => {
  const p = await mount();
  let refused = 0,
    landed = [];
  for (const from of KEYS) {
    pressBeside(p, rowOf(p, "A", from));
    await press("c");
    for (const to of KEYS) {
      if (to === from) continue;
      const before = JSON.stringify(p.params.B);
      pressBeside(p, rowOf(p, "B", to));
      const flash = await press("v");
      assert.notEqual(flash, "none", `${from} → ${to}: the band answered`);
      if (flash === "failed") {
        refused++;
        assert.equal(JSON.stringify(p.params.B), before, `${from} → ${to}: refused, nothing moved`);
      } else landed.push(`${from} → ${to}`);
    }
  }
  // A value crosses only to a row holding the same kind of value (a number to a number, a string to a free string, an
  // object carrying every key the target holds); into a color only from a color, and a gradient never into one kept to
  // one color; nor onto a row with fixed options from anything but another option.
  const kind = (v) => (Array.isArray(v) ? "array" : typeof v),
    COLORED = new Set(["color", "gradient", "ink"]),
    OPTIONED = new Set(["segmented", "radiogrid", "list"]);
  const unexpected = landed
    .map((l) => l.split(" → "))
    .filter(
      ([f, t]) =>
        kind(p.params.A[f]) !== kind(p.params.B[t]) ||
        (COLORED.has(t) && !COLORED.has(f)) ||
        (t === "ink" && f === "gradient") ||
        (OPTIONED.has(t) && !OPTIONED.has(f)),
    );
  for (const pair of ["color → gradient", "gradient → color", "color → ink", "ink → gradient"])
    assert.ok(landed.includes(pair), `${pair}: one color control's value fits another's`);
  assert.deepEqual(
    unexpected,
    [],
    `crossings that broke the rule, of ${landed.length} that landed: ${landed.join(", ")}`,
  );
  assert.ok(refused > 300, `refused ${refused} of ${KEYS.length * (KEYS.length - 1)} cross-type pastes`);
  p.destroy();
});

// A gradient the browser takes isn't always one the color control reads: a stop in var(), a place in calc(). The
// control's set() refuses that, and the paste still said "1 value pasted" and flashed the row, which hadn't moved.
test("a gradient the color control can't read is refused, and counted out of a folder's paste", async () => {
  const p = tweaks("Unread", { tint: "#7c5cff", card: { fill: "#00ff00", size: [5, 0, 10, 1], name: "hello" } });
  document.body.append(p.el);
  await p.ready;
  const tint = p.el.querySelector(".twk-controls > .twk-color"),
    card = p.el.querySelector(".twk-folder-header");
  // what the status region says once the paste has answered (it speaks 100ms on)
  const paste = async (onto, value) => {
    board = JSON.stringify(value);
    pressBeside(p, onto);
    const flash = await press("v");
    await wait(130);
    return [flash, document.querySelector(".twk-sr[role=status]").textContent];
  };
  try {
    assert.deepEqual(await paste(tint, "linear-gradient(90deg, var(--a), #000000)"), ["failed", "Nothing to paste"]);
    assert.equal(p.params.tint, "#7c5cff", "and the row is as it was");
    assert.deepEqual(await paste(tint, "linear-gradient(90deg, #ff0000, #0000ff)"), ["ok", "1 value pasted"]);
    assert.equal(p.params.tint, "linear-gradient(in srgb 90deg, #ff0000 0%, #0000ff 100%)", "one it reads lands");
    // The row's own gradient, copied and pasted back, changes nothing and is no refusal.
    assert.deepEqual(await paste(tint, p.params.tint), ["ok", "1 value pasted"]);
    assert.deepEqual(await paste(tint, "radial-gradient(#ff0000, var(--b))"), ["failed", "Nothing to paste"]);
    assert.match(p.params.tint, /^linear-gradient\(/, "over a gradient too");
    // In a folder the rest lands, and the count is of what did.
    assert.deepEqual(await paste(card, { fill: "conic-gradient(var(--a), #000000)", size: 7, name: "bye" }), [
      "ok",
      "2 values pasted",
    ]);
    assert.deepEqual(p.params.card, { fill: "#00ff00", size: 7, name: "bye" });
    assert.deepEqual(
      await paste(card, { fill: "conic-gradient(#ff0000, #0000ff)", size: 3, name: "three" }),
      ["ok", "3 values pasted"],
      "a gradient it reads is counted with them",
    );
    assert.match(p.params.card.fill, /^conic-gradient\(in srgb /);
    assert.deepEqual(await paste(card, { fill: "conic-gradient(var(--a), #000000)" }), ["failed", "Nothing to paste"]);
  } finally {
    p.destroy();
  }
});

// The browser takes these, so the clip let them through, but the picker can't read them: its set() warned and kept the
// color, and the paste was announced all the same.
test("a color the picker can't read is refused like a gradient it can't, on its row and in a folder", async () => {
  const p = tweaks("Unread2", { tint: "#7c5cff", card: { fill: "#00ff00", size: [5, 0, 10, 1] } });
  document.body.append(p.el);
  await p.ready;
  const tint = p.el.querySelector(".twk-controls > .twk-color"),
    card = p.el.querySelector(".twk-folder-header");
  const paste = async (onto, value) => {
    board = JSON.stringify(value);
    pressBeside(p, onto);
    const flash = await press("v");
    await wait(130);
    return [flash, document.querySelector(".twk-sr[role=status]").textContent];
  };
  const quiet = console.warn;
  console.warn = () => {};
  try {
    for (const v of ["rgb(var(--brand) 0 0)", "oklch(from #ff0000 l c 200)", "hsl(calc(120 + 30) 50% 50%)"])
      assert.deepEqual(await paste(tint, v), ["failed", "Nothing to paste"], v);
    assert.equal(p.params.tint, "#7c5cff");
    assert.deepEqual(await paste(card, { fill: "rgb(var(--x) 0 0)", size: 7 }), ["ok", "1 value pasted"]);
    assert.deepEqual(p.params.card, { fill: "#00ff00", size: 7 });
  } finally {
    console.warn = quiet;
    p.destroy();
  }
});

// The paste was counted by asking the row a second time, after listeners had heard it: a host that answered the paste
// with a set() of its own was then overwritten in the row but not in params.
test("a host that answers a pasted gradient with its own set() is what the row and params both show", async () => {
  const p = tweaks("Host", { tint: "#7c5cff" });
  document.body.append(p.el);
  await p.ready;
  p.on((v) => {
    if (/gradient\(/.test(v.tint)) p.set("tint", "#ff0000");
  });
  try {
    board = JSON.stringify("linear-gradient(90deg, #ff0000, #0000ff)");
    pressBeside(p, p.el.querySelector(".twk-controls > .twk-color"));
    assert.equal(await press("v"), "ok");
    assert.equal(p.params.tint, "#ff0000");
    const text = p.el.querySelector(".twk-color-text");
    assert.deepEqual([text.hidden, text.value.toLowerCase()], [false, "#ff0000"], "the row shows the host's color");
  } finally {
    p.destroy();
  }
});

// The refusal was first judged by the value: a gradient that left the row as it was counted as refused, unless the text
// pasted was the row's own CSS to the byte. So the same clipboard pasted twice, or one gradient written two ways,
// said "Nothing to paste". The row is asked now: a gradient it reads is pasted, whatever it already shows.
test("a gradient the row already shows, pasted again or written another way, is still pasted", async () => {
  const p = tweaks("Again", { tint: "#7c5cff", card: { fill: "#00ff00", size: [5, 0, 10, 1] } });
  document.body.append(p.el);
  await p.ready;
  const tint = p.el.querySelector(".twk-controls > .twk-color"),
    card = p.el.querySelector(".twk-folder-header");
  const paste = async (onto, value) => {
    board = JSON.stringify(value);
    pressBeside(p, onto);
    const flash = await press("v");
    await wait(130);
    return [flash, document.querySelector(".twk-sr[role=status]").textContent];
  };
  try {
    const css = "linear-gradient(90deg, #f00, #00f)";
    assert.deepEqual(await paste(tint, css), ["ok", "1 value pasted"]);
    assert.deepEqual(await paste(tint, css), ["ok", "1 value pasted"], "the same clipboard again");
    assert.deepEqual(
      await paste(tint, "linear-gradient(to right, #ff0000, #0000ff)"),
      ["ok", "1 value pasted"],
      "written another way",
    );
    const folder = { fill: "conic-gradient(#ff0000, #0000ff)", size: 7 };
    assert.deepEqual(await paste(card, folder), ["ok", "2 values pasted"]);
    assert.deepEqual(await paste(card, folder), ["ok", "2 values pasted"], "a folder's paste again keeps its count");
  } finally {
    p.destroy();
  }
});
