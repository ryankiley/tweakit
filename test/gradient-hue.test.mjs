/* A gradient's hue method (`longer`, `increasing`, `decreasing`) is kept, so the editor takes it into account
 * everywhere it makes colors or stops: a new stop is mixed the gradient's way round, a flip mirrors a hue that turns one
 * way into one that turns the other, and a gradient made fresh from one color goes the shorter way. */
import test from "node:test";
import assert from "node:assert/strict";
import "./_setup-dom.mjs";
import { loadSingle } from "./_helpers.mjs";
import { bundle } from "./_bundle.mjs";

const { tweaks } = await loadSingle();
const { parseGradient } = await bundle("src/tweaks/gradient-css.ts");
const RAMP = (way) => `linear-gradient(in oklch ${way} hue 90deg, oklch(0.6 0.2 30), oklch(0.6 0.2 260))`;
const mount = async (fill) => {
  const p = tweaks("Hue", { fill });
  document.body.append(p.el);
  await p.ready;
  return p;
};

// 30° to 260°: the shorter way passes 325°, the longer way 145°
for (const [way, mid] of [
  ["shorter", 325],
  ["longer", 145],
  ["increasing", 145],
  ["decreasing", 325],
]) {
  test(`a stop added midway on a ${way}-hue ramp lands on it, at ${mid}°`, async () => {
    const p = await mount(RAMP(way));
    const bar = p.el.querySelector(".twk-gradient-bar");
    bar.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, bottom: 28, right: 100, height: 28 });
    p.el.querySelector(".twk-gradient-rail").getBoundingClientRect = bar.getBoundingClientRect;
    bar.dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true, clientX: 50, clientY: 14 }));
    const stops = parseGradient(p.params.fill).stops;
    p.destroy();
    assert.equal(stops.length, 3);
    const h = +/oklch\([\d.]+ [\d.]+ ([\d.]+)/.exec(stops[1].color)[1];
    assert.ok(Math.abs(h - mid) < 0.5, `${stops[1].color}`);
  });
}

test("a flip mirrors increasing into decreasing and back; longer stays longer", async () => {
  const p = await mount(RAMP("increasing"));
  const flip = () => (p.el.querySelector(".twk-gradient-flip").click(), parseGradient(p.params.fill).hue);
  assert.equal(flip(), "decreasing");
  assert.equal(flip(), "increasing");
  p.set("fill", RAMP("longer"));
  assert.equal(flip(), "longer");
  p.destroy();
});

test("a gradient made fresh from one color goes the shorter way, whatever the last one did", async () => {
  const p = await mount(RAMP("longer"));
  const seg = (label) =>
    [...p.el.querySelectorAll(".twk-color-pop button, .twk-color-pop [role=radio]")].find(
      (b) => b.textContent.trim() === label,
    );
  seg("Solid").click();
  p.set("fill", "oklch(0.7 0.2 150)");
  seg("Linear").click();
  assert.match(p.params.fill, /^linear-gradient\(in oklch 90deg, /);
  p.destroy();
});
