/* A color keeps the notation it was written in and the precision it needs. "#ff0000" read back as oklch(63% 0.26 29):
 * code expecting hex broke, pasted values drifted, and the rounding changed 98% of colors (#939796's faint green read
 * as gray). A gray's hue came out as float noise (white as hue 180, cyan), which bends every oklch gradient through
 * it. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle, key, warnings } from "./_helpers.mjs";
import { bundle } from "./_bundle.mjs";

const { tweaks, createColorPicker } = await loadSingle();
const { serialize, convert } = await bundle("src/wide-gamut.ts");

test("a color reads back exactly as it was written, in any notation the picker edits", async () => {
  const written = {
    hex: "#ff0000",
    short: "#7C5CFF",
    rgb: "rgb(10 20 30)",
    legacy: "rgba(10, 20, 30, 0.5)",
    hsl: "hsl(200 50% 40%)",
    ok: "oklch(0.6 0.2 280)",
    p3: "color(display-p3 1 0 0)",
  };
  const p = tweaks("W", written);
  await p.ready;
  assert.deepEqual({ ...p.params }, written);
  p.set("hex", "#00ff00");
  assert.equal(p.params.hex, "#00ff00", "set() keeps the string too");
  p.destroy();
});

test("an edit writes the color's own notation, a digit finer than the readout", async () => {
  const hex = createColorPicker({ value: "#7c5cff", onChange: () => {} });
  document.body.append(hex.el);
  await hex.ready;
  // a hue-strip step, the smallest edit from the keyboard
  key(hex.el.querySelector(".twk-wg-hue"), { key: "ArrowRight" });
  assert.match(hex.get(), /^#[0-9A-F]{6}$/, `hex stays hex, upper-case (${hex.get()})`);
  const picker = createColorPicker({ value: "oklch(62% 0.0047 165)", onChange: () => {} });
  document.body.append(picker.el);
  await picker.ready;
  const plane = picker.el.querySelector(".twk-wg-hue");
  key(plane, { key: "ArrowRight" });
  assert.match(picker.get(), /^oklch\(62% 0\.005 166\)$/, `a faint tint keeps its chroma (${picker.get()})`);
  picker.el.remove();
  hex.el.remove();
});

test("a gray's hue is written none, so a gradient through it doesn't bend", async () => {
  const picker = createColorPicker({ value: "#ffffff", mode: "oklch", onChange: () => {} });
  document.body.append(picker.el);
  await picker.ready;
  key(picker.el.querySelector(".twk-wg-hue"), { key: "ArrowRight" });
  assert.equal(picker.get(), "oklch(100% 0 none)");
  const hsl = createColorPicker({ value: "#808080", mode: "hsl", onChange: () => {} });
  document.body.append(hsl.el);
  await hsl.ready;
  key(hsl.el.querySelector(".twk-wg-hue"), { key: "ArrowRight" });
  assert.match(hsl.get(), /^hsl\(none 0% 50\.\d%\)$/);
  picker.el.remove();
  hsl.el.remove();
});

test("HSL's black and white have no hue, whatever float noise makes of S", async () => {
  // S divides by min(L, 1 - L), so a breath off black read as hsl(247 100% 0%) and bent an `in hsl` gradient through
  // it.
  assert.equal(
    serialize(convert([1, 1, 0.99999], "srgb", "oklch"), "hsl", 1),
    "hsl(none 0% 100%)",
    "white was hsl(60 100% 100%)",
  );
  assert.equal(serialize([0.99999, 0.0001, 350], "hsl", 1), "hsl(none 0% 100%)", "white was hsl(300 100% 100%)");
  assert.equal(
    serialize(convert([0.00001, 0, 0.00002], "srgb", "oklch"), "hsl", 1),
    "hsl(none 0% 0%)",
    "black was hsl(270 100% 0%)",
  );
  const p = createColorPicker({ value: "oklch(0.1% 0.1 256)", mode: "hsl", onChange: () => {} });
  document.body.append(p.el);
  await p.ready;
  const hue = p.el.querySelector(".twk-wg-hue");
  key(hue, { key: "ArrowRight" });
  assert.equal(p.get(), "hsl(none 0% 0%)", "an edit next to black was hsl(247 100% 0%)");
  p.set(p.get());
  key(hue, { key: "ArrowRight" });
  assert.equal(p.get(), "hsl(none 0% 0%)", "and it reads back in without drifting");
  p.el.remove();
  // LCH and OKLCH test chroma, which doesn't blow up at either end: a real chroma at L 0 keeps its hue.
  assert.equal(serialize([0, 0.1, 256], "oklch", 1), "oklch(0% 0.1 256)");
  assert.match(serialize([0, 0.1, 256], "lch", 1), /^lch\(0% [1-9][\d.]* \d[\d.]*\)$/);
});

test("an edit keeps the written flavor of its notation: color(srgb), legacy commas, the rgba and hsla names", async () => {
  // color(srgb 1 0 0) came back rgb(255 0 0) after one hue nudge, and hsla(200, 50%, 40%, 0.5) as hsl(… / 0.5).
  const nudged = async (value, then) => {
    const p = createColorPicker({ value, onChange: () => {} });
    document.body.append(p.el);
    await p.ready;
    if (then) then(p);
    key(p.el.querySelector(".twk-wg-hue"), { key: "ArrowRight" });
    const out = p.get();
    p.el.remove();
    return out;
  };
  assert.match(
    await nudged("color(srgb 1 0 0)"),
    /^color\(srgb 0\.9\d+ 0\.\d+ 0\)$/,
    "red, a hue step on, at the edge",
  );
  assert.match(await nudged("color(srgb 0.2 0.4 0.6 / 0.5)"), /^color\(srgb [\d.]+ [\d.]+ [\d.]+ \/ 0\.5\)$/);
  assert.match(await nudged("hsla(200, 50%, 40%, 0.5)"), /^hsla\([\d.]+, [\d.]+%, [\d.]+%, 0\.5\)$/);
  assert.match(await nudged("hsl(200, 50%, 40%)"), /^hsl\([\d.]+, [\d.]+%, [\d.]+%\)$/);
  assert.match(await nudged("rgba(10, 20, 30, 0.5)"), /^rgba\([\d.]+, [\d.]+, [\d.]+, 0\.5\)$/);
  assert.match(await nudged("rgb(10, 20, 30)"), /^rgb\([\d.]+, [\d.]+, [\d.]+\)$/, "no alpha slot it didn't have");
  assert.match(await nudged("rgba(10 20 30 / 0.5)"), /^rgba\([\d.]+ [\d.]+ [\d.]+ \/ 0\.5\)$/);
  assert.equal(
    await nudged("hsl(0, 0%, 50%)"),
    "hsl(0, 0%, 50%)",
    "legacy syntax can't carry none, so a gray's hue writes 0",
  );
  // Picking a mode from the dropdown is picking its notation: the flavor goes with it.
  const pick = (m) => (p) => {
    const sel = p.el.querySelector(".twk-color-mode");
    sel.value = m;
    sel.dispatchEvent(new window.Event("change"));
  };
  assert.match(await nudged("hsla(200, 50%, 40%, 0.5)", pick("oklch")), /^oklch\(.* \/ 0\.5\)$/);
  assert.match(
    await nudged("color(srgb 1 0 0)", (p) => {
      pick("hsl")(p);
      pick("srgb")(p);
    }),
    /^rgb\(\d/,
  );
  // set() takes the new string's flavor, and a seeded mode (a gradient's blend space) never takes one.
  assert.match(
    await nudged("#7c5cff", (p) => p.set("rgba(10, 20, 30, 0.5)")),
    /^rgba\([\d.]+, [\d.]+, [\d.]+, 0\.5\)$/,
  );
  const seeded = createColorPicker({ value: "hsla(200, 50%, 40%, 0.5)", mode: "hsl", onChange: () => {} });
  document.body.append(seeded.el);
  await seeded.ready;
  key(seeded.el.querySelector(".twk-wg-hue"), { key: "ArrowRight" });
  assert.match(seeded.get(), /^hsl\([\d.]+ [\d.]+% [\d.]+% \/ 0\.5\)$/);
  seeded.el.remove();
});

test("a hostile number isn't handed back as written: it reads as the picker normalizes it", async () => {
  const p = tweaks("H", { c: "#ff0000" });
  await p.ready;
  p.set("c", "oklab(0.5 1e999 -1e999)");
  assert.ok(!/e999/.test(p.params.c), p.params.c);
  p.destroy();
});

test("a color row opens in the mode its schema names, and in its notation without one", async () => {
  const p = tweaks("M", { seeded: { type: "color", value: "#7c5cff", mode: "oklch" }, plain: "#7c5cff" });
  await p.ready;
  document.body.append(p.el);
  // the easing menu beside it shares its look, and is a gradient's
  const modes = [...p.el.querySelectorAll(".twk-color-pop .twk-color-mode:not(.twk-gradient-ease)")].map(
    (sel) => sel.value,
  );
  assert.deepEqual(modes, ["oklch", "hex"]);
  assert.equal(p.params.seeded, "#7c5cff", "the mode changes the editor, not the value");
  p.destroy();
});

test("a hex's digits and a color() space name aren't read as numbers, so they read back as written too", async () => {
  // #1E40AF scanned as 1e40 and rec2020 as 2020, both past the hostile-number cut, so each came back rewritten
  // unedited.
  const written = {
    a: "#1E40AF",
    b: "#2E8B57",
    c: "#9e9",
    d: "#3e4",
    e: "color(rec2020 0.12345 0.5 0.25)",
    f: "#1e5000",
  };
  const p = tweaks("D", written);
  await p.ready;
  assert.deepEqual({ ...p.params }, written);
  p.set("a", "color(rec2020 1e999 0 0)");
  assert.ok(!/e999/.test(p.params.a), `a hostile argument is still normalized (${p.params.a})`);
  p.destroy();
});

// With no canvas to ask (jsdom, a worker), any word passed as a color and parsed as black: a stored "junk" loaded
// #000000.
test("a stored or set color that can't be read keeps the default, and says so, even with no canvas", async () => {
  const warns = [],
    warn = console.warn;
  console.warn = (...a) => warns.push(a.join(" "));
  try {
    localStorage.setItem("tw:t-junk-color", JSON.stringify({ v: 1, values: { c: "junk" } }));
    const p = tweaks("J", { c: "#ff0000" }, { persist: "t-junk-color" });
    await p.ready;
    assert.equal(p.params.c, "#ff0000");
    p.set("c", "nope");
    assert.equal(p.params.c, "#ff0000");
    assert.equal(warns.filter((w) => /isn’t a color — kept #ff0000/.test(w)).length, 2, warns.join("\n"));
    p.destroy();
  } finally {
    console.warn = warn;
    localStorage.removeItem("tw:t-junk-color");
  }
});

// color(srgb …) opened with the dropdown on RGB while edits wrote color(srgb …), and choosing RGB again fired no
// change, so rgb() came back only by way of another mode.
test("a kept flavor shows as its own option beside its mode's, so choosing the mode drops it", async () => {
  const open = async (value) => {
    const p = createColorPicker({ value, onChange: () => {} });
    document.body.append(p.el);
    await p.ready;
    return [p, p.el.querySelector(".twk-color-mode")];
  };
  const shown = (sel) => sel.selectedOptions[0].textContent;
  for (const [value, mode, label] of [
    ["color(srgb 1 0 0)", "srgb", "color(srgb)"],
    ["rgba(10 20 30 / 0.5)", "srgb", "rgba()"],
    ["hsla(200, 50%, 40%, 0.5)", "hsl", "hsla(,)"],
    ["hsl(200, 50%, 40%)", "hsl", "hsl(,)"],
    ["rgb(10, 20, 30)", "css", "rgb(,)"],
  ]) {
    const [p, sel] = await open(value);
    assert.equal(shown(sel), label, value);
    assert.equal(sel.selectedOptions[0].previousElementSibling.value, mode, `${value}: right after its mode's option`);
    sel.value = mode;
    sel.dispatchEvent(new window.Event("change"));
    assert.equal(sel.value, mode);
    assert.ok(![...sel.options].some((o) => o.value === "kept"), `${value}: the kept option goes`);
    key(p.el.querySelector(".twk-wg-hue"), { key: "ArrowRight" });
    assert.match(
      p.get(),
      mode === "srgb" ? /^rgb\(\d[^,]*\)$/ : mode === "hsl" ? /^hsl\([^,]*\)$/ : /^rgba\(.*, 1\)$/,
      `${value}: an edit writes the mode's own notation (${p.get()})`,
    );
    p.set(value);
    assert.equal(shown(sel), label, "set() brings the flavor and its option back");
    p.el.remove();
  }
  for (const value of ["rgb(10 20 30)", "rgba(10, 20, 30, 0.5)", "hsl(200 50% 40%)", "#7c5cff", "oklch(0.6 0.2 280)"]) {
    const [p, sel] = await open(value);
    assert.ok(
      ![...sel.options].some((o) => o.value === "kept"),
      `${value}: its mode writes it as is, so no extra option`,
    );
    p.el.remove();
  }
});

test("every color() space isColor() takes is read, and kept as written until an edit", async () => {
  // xyz, xyz-d50, xyz-d65, srgb-linear and a98-rgb loaded as the kit default oklch(70% 0.1 280), and prophoto-rgb as
  // OKLCH, each overwriting the param without a word. Each here is sRGB red, in published coordinates for its space.
  const red = {
    xyz: "color(xyz 0.41239 0.21264 0.01933)",
    d65: "color(xyz-d65 0.41239 0.21264 0.01933)",
    d50: "color(xyz-d50 0.4360 0.2225 0.0139)",
    lin: "color(srgb-linear 1 0 0)",
    a98: "color(a98-rgb 0.8586 0 0)",
    pro: "color(prophoto-rgb 0.7022 0.2757 0.1036)",
  };
  const p = tweaks("X", red);
  await p.ready;
  document.body.append(p.el);
  assert.deepEqual({ ...p.params }, red);
  const [L, C, H] = convert([1, 0, 0], "srgb", "oklch");
  const hues = [...p.el.querySelectorAll(".twk-wg-hue")]; // each row's closed popover, in schema order
  assert.equal(hues.length, 6);
  hues.forEach((h) => key(h, { key: "ArrowRight" })); // one hue step each
  // A hue step keeps chroma's share of the ceiling, which narrows past red, so chroma eases off a little.
  const want = new RegExp(`^oklch\\(${+(L * 100).toFixed(1)}% 0\\.2\\d+ ${+(H + 1).toFixed(1)}\\)$`);
  for (const k of Object.keys(red)) assert.match(p.params[k], want, `${k}: read as sRGB red, then edited in OKLCH`);
  assert.equal(new Set(Object.values(p.params)).size, 1, "and all six land on the same color");
  assert.ok(+p.params.xyz.split(" ")[1] < C, "chroma eased off");
  p.destroy();
});

// A default written oklch(50% 0 120) came back by reset as the same string with the picker still on the hue it had
// been turned to, so the first edit after a reset went off in that hue and not the default's: reset, undo and
// fromJSON all write through set(), which kept the picker's hue for any color with no chroma.
test("a reset, an undo and a fromJSON put an oklch() gray back with the hue it names, so the next edit starts from it", async () => {
  const build = async () => {
    const p = tweaks("K", { ink: "oklch(50% 0 120)" }, { undo: true });
    document.body.append(p.el);
    await p.ready;
    const q = (s) => p.el.querySelector(s);
    return {
      p,
      turn: () => {
        for (let i = 0; i < 18; i++) key(q(".twk-wg-hue"), { key: "ArrowRight", shiftKey: true }); // 120 → 300
      },
      tint: () => key(q(".twk-wg-area"), { key: "ArrowRight", shiftKey: true }), // chroma up from nothing
      hue: () => q(".twk-wg-hue").getAttribute("aria-valuenow"),
    };
  };
  const fresh = await build();
  fresh.tint();
  const first = fresh.p.params.ink;
  assert.match(first, /^oklch\(50% 0\.\d+ 120\)$/, `a fresh panel's first edit is at the written hue (${first})`);
  fresh.p.destroy();
  for (const [how, back] of [
    ["reset", (p) => p.reset()],
    [
      "undo",
      (p) => {
        for (let i = 0; i < 30 && p.params.ink !== "oklch(50% 0 120)"; i++) p.undo(); // the tint, then the turn
      },
    ],
    ["fromJSON", (p) => p.fromJSON({ values: { ink: "oklch(50% 0 120)" } })],
  ]) {
    const k = await build();
    k.turn();
    k.tint();
    assert.match(k.p.params.ink, /^oklch\(50% 0\.\d+ 300\)$/, `${how}: turned and tinted (${k.p.params.ink})`);
    back(k.p);
    assert.equal(k.p.params.ink, "oklch(50% 0 120)", `${how}: the string is back`);
    assert.equal(k.hue(), "120", `${how}: and so is its hue`);
    k.tint();
    assert.equal(k.p.params.ink, first, `${how}: the next edit is the one a fresh panel makes`);
    k.p.destroy();
  }
});

// The notice for a gradient that isn't read was only for a row that takes gradients, so a row kept to one color
// opened on the kit's default purple without a word.
test("a gradient written for a color kept to one color isn't read, and says so", async () => {
  let p;
  const said = await warnings(async () => {
    p = tweaks("L", {
      ink: { type: "color", value: "linear-gradient(90deg, #ff0000, #0000ff)", gradient: false },
      plain: { type: "color", value: "#ff0000", gradient: false },
    });
    await p.ready;
  });
  assert.equal(said.length, 1, said.join("\n"));
  assert.match(said[0], /"Ink": its value isn’t a CSS gradient this control reads; it opens on the default/);
  assert.doesNotMatch(p.params.ink, /gradient/);
  assert.equal(p.params.plain, "#ff0000");
  p.destroy();
});

// { type: "gradient", stops: [...] } was the gradient control's schema. With the type gone and no `value` on it, it
// read as a folder whose children were named type and stops, and params held { type: "gradient" }.
test("a schema still written for the gradient type is skipped and points at color, not built as a folder", async () => {
  let p;
  const said = await warnings(async () => {
    p = tweaks("G", {
      sky: {
        type: "gradient",
        stops: [
          ["#ff0000", 0],
          ["#0000ff", 1],
        ],
      },
      tint: "#7c5cff",
    });
    await p.ready;
  });
  assert.deepEqual({ ...p.params }, { tint: "#7c5cff" }, "no folder, and no stale key on params");
  assert.equal(said.length, 1, said.join("\n"));
  assert.match(said[0], /"sky": "gradient" isn’t a control type — did you mean "color"\? It is skipped/);
  p.destroy();
});
