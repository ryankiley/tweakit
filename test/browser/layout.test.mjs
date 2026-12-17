/* Layout in a real browser — what jsdom can't see: row heights, label insets, content that spills out of the panel,
 * page
 * overflow on a phone, and a header drag. Runs Playwright's Chromium against the built dist/ and the docs site, or the
 * engine TW_BROWSER names (webkit, firefox); `npm run test:browser` builds first, and CI runs it as its own job, once
 * in Chromium and once in WebKit. Geometry, not pixels: a design change that keeps the frame passes, one that breaks
 * it fails. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as playwright from "playwright";

const ENGINE = process.env.TW_BROWSER || "chromium";
const engine = playwright[ENGINE];
if (!engine?.launch) throw new Error(`TW_BROWSER="${ENGINE}" names no Playwright engine (chromium, webkit, firefox)`);

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};
// dist/ at the root, the fixture under /fixture/.
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const file = p.startsWith("/fixture/") ? path.join(ROOT, "test/browser", p.slice(9)) : path.join(ROOT, "dist", p);
  try {
    // read before answering: a missing file (a fixture page's favicon) is then a 404, not a request left hanging
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
let browser, base;
before(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await engine.launch();
});
after(async () => {
  await browser?.close();
  server.close();
});

const open = async (url, viewport = { width: 1280, height: 900 }) => {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base + url);
  return { page, errors };
};
const fixture = async () => {
  const o = await open("/fixture/fixture.html");
  await o.page.waitForSelector("body[data-ready]");
  return o;
};
const panelOf = (page, name) =>
  page.locator(".twk-panel", { has: page.locator(".twk-title", { hasText: new RegExp(`^${name}$`) }) });
// Every row of every panel on the page: its height and its own label's left edge. A tab page is a .twk-controls too, so
// its rows count; an inactive page measures 0 wide and drops out. A folder's .twk-controls is its rows' box, not a row.
const rows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".twk-panel")].flatMap((p) => {
      const panel = p.querySelector(".twk-title")?.textContent;
      return [...p.querySelectorAll(".twk-controls > *, .twk-folder-body > :not(.twk-controls)")]
        .map((r) => {
          const b = r.getBoundingClientRect(),
            label = r.querySelector(
              ":scope > :is(.twk-row-label, .twk-radiogrid-label), :scope > .twk-slider > .twk-slider-label, :scope > .twk-trigger > .twk-trigger-label, :scope > .twk-select-trigger > :first-child",
            );
          return {
            panel,
            cls: r.classList[0],
            height: b.height,
            width: b.width,
            labelIn: label && label.getBoundingClientRect().width ? label.getBoundingClientRect().left - b.left : null,
          };
        })
        .filter((r) => r.width);
    }),
  );
// Every visible element in every panel against its panel's content box, so text or buttons that run out of a row that
// itself fits are caught too. Sideways only: the draggable header reaches up into the padding by design. An element
// under an ancestor that clips sideways, or clipped itself (the 1px screen-reader regions), is skipped, as clipped
// overflow is fine; so is a portaled pop, which sits on the page, not in the panel. An icon may hang its side-bearing
// out (a folder's chevron is pulled 2px past the edge so its glyph lines up), up to the select chevron's 4px.
const spills = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".twk-panel")].flatMap((p) => {
      const pr = p.getBoundingClientRect(),
        cs = getComputedStyle(p),
        panel = p.querySelector(".twk-title")?.textContent;
      const lo = pr.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft),
        hi = pr.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
      const clipped = (e) => {
        if (getComputedStyle(e).clipPath !== "none") return true;
        for (let a = e.parentElement; a && a !== p; a = a.parentElement) {
          const s = getComputedStyle(a);
          if (s.overflowX !== "visible" || s.clipPath !== "none") return true;
        }
        return false;
      };
      return [...p.querySelectorAll("*")].flatMap((e) => {
        const b = e.getBoundingClientRect(),
          out = Math.max(lo - b.left, b.right - hi);
        if (
          !b.width ||
          !b.height ||
          out <= (e instanceof SVGSVGElement ? 4 : 0.5) ||
          e.closest(".twk-portal") ||
          clipped(e)
        )
          return [];
        return [
          `${panel} › ${(typeof e.className === "string" && e.className.split(" ")[0]) || e.tagName.toLowerCase()} runs ${out.toFixed(1)}px out`,
        ];
      });
    }),
  );
// offsetHeight: the layout box, not a popover's scale-in transform.
const boxes = (page, sel) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)]
        .filter((e) => e.offsetHeight)
        .map((e) => ({ cls: e.classList[0], h: e.offsetHeight, lh: getComputedStyle(e).lineHeight })),
    sel,
  );
// A height set by `line-height: normal` follows the font: the Linux CI's fonts, an author's on the Mac. A px one
// doesn't.
// An empty list passes every check, so a selector that stops matching would turn its check off: it fails instead.
const pinned = (list, h) => {
  assert.ok(list.length, `nothing to measure for ${h}px`);
  for (const b of list) {
    assert.equal(b.h, h, `${b.cls} is ${b.h}px tall`);
    assert.match(b.lh, /px$/, `${b.cls} sizes from line-height ${b.lh}`);
  }
};

test("every one-line control is one 32px row, its label 12px in", async () => {
  const { page, errors } = await fixture();
  const got = (await rows(page)).filter((r) => r.panel === "Rows");
  assert.equal(got.length, 16, "one row per control");
  for (const r of got) assert.equal(Math.round(r.height), 32, `${r.cls} is ${r.height}px tall`);
  const labeled = got.filter((r) => r.labelIn != null && r.cls !== "twk-button");
  assert.ok(labeled.length >= 9, `labels found on ${labeled.length} rows`);
  for (const r of labeled) assert.equal(Math.round(r.labelIn), 12, `${r.cls}'s label sits ${r.labelIn}px in`);
  assert.deepEqual(errors, []);
  await page.close();
});

test("every chip (segment, radio cell, tab, the motion editor's mode toggle) is 24px, and a group's button is a row high, on a px line-height", async () => {
  const { page, errors } = await fixture();
  await panelOf(page, "Rows").locator(".twk-motion .twk-trigger").click();
  await page.waitForFunction(() => document.querySelectorAll(".twk-motion-pop.is-open .twk-seg-btn").length >= 2);
  for (const sel of [".twk-seg-btn", ".twk-motion-pop .twk-seg-btn", ".twk-radiogrid-btn", ".twk-tabs-tab"]) {
    const got = await boxes(page, sel);
    assert.ok(got.length >= 2, `found ${got.length} ${sel}`);
    pinned(got, 24);
  }
  pinned(await boxes(page, ".twk-buttongroup-btn"), 32); // each its own box, as the Go button is
  assert.deepEqual(errors, []);
  await page.close();
});

test("headers, a graphless monitor, list options, the color mode select and numeric fields keep their heights on px line-heights", async () => {
  const { page, errors } = await fixture();
  const heads = await page.evaluate(() =>
    [...document.querySelectorAll(".twk-panel")].map((p) => [
      p.querySelector(".twk-title").textContent,
      p.querySelector(".twk-header").offsetHeight,
    ]),
  );
  assert.deepEqual(
    heads,
    [
      ["Rows", 44],
      ["Wide", 44],
      ["Float", 44],
      ["Bare", 37],
    ],
    "44 with the toolbar's 24px buttons, 37 without",
  );
  pinned(await boxes(page, ".twk-title"), 17);
  // A monitor is a row of the row height, whatever its font; its label and reading size from px line-heights.
  assert.deepEqual(
    (await boxes(page, ".twk-fps")).map((b) => b.h),
    [32],
  );
  pinned(await boxes(page, ".twk-fps-label, .twk-fps-val"), 17);
  await panelOf(page, "Rows").locator(".twk-select-trigger").click();
  await page.waitForSelector(".twk-select-dropdown.is-open .twk-select-option");
  pinned(await boxes(page, ".twk-select-dropdown.is-open .twk-select-option"), 30);
  await page.keyboard.press("Escape");
  await panelOf(page, "Rows").locator(".twk-color .twk-trigger").first().click();
  await page.waitForSelector(".twk-color-pop.is-open .twk-color-mode");
  pinned(await boxes(page, ".twk-color-pop.is-open .twk-color-mode"), 28);
  const fields = await page.evaluate(() =>
    [...document.querySelectorAll(".twk-color-pop.is-open .twk-field")]
      .filter((f) => f.querySelector(".twk-field-label").offsetHeight)
      .map((f) => ({
        cls: "twk-field",
        h: f.offsetHeight,
        lh:
          [".twk-field-label", ".twk-num, .twk-color-chan-input"]
            .map((s) => getComputedStyle(f.querySelector(s)).lineHeight)
            .find((l) => !l.endsWith("px")) ?? "px",
      })),
  );
  assert.ok(fields.length >= 3, `found ${fields.length} labeled fields`);
  pinned(fields, 44);
  assert.deepEqual(errors, []);
  await page.close();
});

test("long options, long tab titles, a wide button group and a long label stay inside a 280px panel", async () => {
  const { page, errors } = await fixture();
  const width = await page.evaluate(() =>
    [...document.querySelectorAll(".twk-panel")].map((p) => p.getBoundingClientRect().width),
  );
  assert.deepEqual(width, [280, 280, 280, 280]);
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll(".twk-tabs-page")].some((t) => t.offsetWidth && t.querySelector(".twk-slider")),
    ),
    "the open tab page's rows are measured too",
  );
  assert.deepEqual(await spills(page), []);
  assert.deepEqual(errors, []);
  await page.close();
});

// A panel of its own on the fixture page, built by the test so the shared panels the others count stay as they are.
const build = (page, name, schema, opts) =>
  page.evaluate(
    async ([n, s, o]) => {
      const { tweaks } = await import("/tweaks/core.js");
      const p = tweaks(n, s, o);
      document.body.append(p.el);
      await p.ready;
      (window.built ||= {})[n] = p;
    },
    [name, schema, opts],
  );

test("a radio grid's pill lands on the picked cell, along a row and down the grid; a label-less row fills it in equal cells", async () => {
  const { page, errors } = await fixture();
  await build(page, "Grids", {
    align: { type: "radiogrid", cols: 3, options: ["TL", "T", "TR", "L", "C", "R", "BL", "B", "BR"], value: "C" },
    ratio: { type: "segmented", label: "", options: ["16:9", "1:1", "9:16", "Free"], value: "1:1" },
  });
  const grids = panelOf(page, "Grids");
  // the pill's box against the picked cell's, once the slide has settled
  const off = () =>
    grids.locator(".twk-radiogrid-grid").evaluateAll((gs) =>
      gs.map((g) => {
        const a = g.querySelector(".twk-radiogrid-pill").getBoundingClientRect(),
          b = g.querySelector('[data-active="true"]').getBoundingClientRect();
        return Math.max(...[a.left - b.left, a.top - b.top, a.width - b.width, a.height - b.height].map(Math.abs));
      }),
    );
  for (const cell of ["TR", "BL", "9:16"]) {
    await grids.getByRole("radio", { name: cell, exact: true }).click();
    await page.waitForTimeout(400);
    for (const d of await off()) assert.ok(d <= 0.5, `after ${cell}, the pill is ${d}px off its cell`);
  }
  // a cleared pick shows no pill
  const shown = () =>
    grids.locator(".twk-radiogrid-pill").evaluateAll((ps) => ps.map((p) => getComputedStyle(p).display));
  await page.evaluate(() => window.built.Grids.set("align", null));
  assert.deepEqual(await shown(), ["none", "block"]);
  await page.evaluate(() => window.built.Grids.set("align", "C"));
  assert.deepEqual(await shown(), ["block", "block"]);
  const ratio = await grids
    .locator(".twk-radiogrid", { has: page.getByRole("radio", { name: "Free" }) })
    .evaluate((r) => [
      r.getBoundingClientRect().width,
      ...[...r.querySelectorAll(".twk-radiogrid-btn")].map((b) => b.getBoundingClientRect().width),
    ]);
  assert.equal(ratio.length, 5, "four cells on one line");
  for (const w of ratio.slice(2)) assert.ok(Math.abs(w - ratio[1]) <= 0.5, `equal cells: ${ratio.slice(1)}`);
  assert.ok(
    ratio.slice(1).reduce((a, b) => a + b) + 3 * 4 >= ratio[0] - 8 - 0.5,
    "the cells fill the row inside its 4px frame",
  );
  // Set while their tab page was hidden, a grid's pill and a toggle's are on the pick the frame the page shows, not
  // growing to it.
  await build(page, "Paged", {
    tabs: {
      type: "tabs",
      pages: { One: { x: [1, 0, 2, 0.1] }, Two: { pick: { type: "radiogrid", options: ["a", "b", "c"] }, on: false } },
    },
  });
  const revealed = await panelOf(page, "Paged").evaluate(async (p) => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const tabs = p.querySelectorAll(".twk-tabs-tab");
    tabs[1].click();
    await frame();
    tabs[0].click();
    await frame();
    window.built.Paged.setMany({ "tabs.two.pick": "c", "tabs.two.on": true });
    tabs[1].click();
    await frame();
    return [".twk-radiogrid", ".twk-seg"].map((g) => {
      const a = p.querySelector(`${g} [class*="-pill"]`).getBoundingClientRect(),
        b = p.querySelector(`${g} [data-active="true"]`).getBoundingClientRect();
      return Math.max(...[a.left - b.left, a.width - b.width].map(Math.abs));
    });
  });
  for (const d of revealed) assert.ok(d <= 0.5, `a pill is ${d}px off its pick as the page shows: ${revealed}`);
  assert.deepEqual(errors, []);
  await page.close();
});

test("under a pinned scheme, a shadow's pane and its color pane open side by side and the page stays live", async () => {
  // Regression: each open pane watched the page for a scheme pin and re-carried it to itself, which the other pane heard
  // as a change: with two panes open the two woke each other without end, and the tab froze.
  const { page, errors } = await fixture();
  await page.evaluate(() => document.documentElement.setAttribute("data-twk-scheme", "dark"));
  await build(page, "Lift", { drop: { type: "shadow", color: "#ff0000" } });
  await panelOf(page, "Lift").locator(".twk-shadow > .twk-trigger").click();
  await page.locator(".twk-shadow-pop.is-open .twk-shadow-color").click();
  await page.waitForFunction(() => document.querySelectorAll(".twk-color-pop.is-open").length === 2);
  await page.waitForTimeout(400); // both settled; a page that froze here never answers the next call
  const panes = await page.evaluate(() =>
    [...document.querySelectorAll(".twk-color-pop.is-open")].map((n) => {
      const b = n.getBoundingClientRect();
      return { scheme: n.getAttribute("data-twk-scheme"), l: b.left, r: b.right, t: b.top, b: b.bottom };
    }),
  );
  assert.deepEqual(
    panes.map((p) => p.scheme),
    ["dark", "dark"],
    "both carry the page's pin",
  );
  const [a, b] = panes;
  assert.ok(a.r <= b.l + 0.5 || b.r <= a.l + 0.5, "the second pane sits beside the first, not over it");
  // The pin flipped under two open panes reaches both, once.
  await page.evaluate(() => document.documentElement.setAttribute("data-twk-scheme", "light"));
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".twk-color-pop.is-open")].every(
      (n) => n.getAttribute("data-twk-scheme") === "light",
    ),
  );
  assert.deepEqual(errors, []);
  await page.close();
});

test("a progress row is its slider and one square button; a play runs the value, and the button reads Pause meanwhile", async () => {
  const { page, errors } = await fixture();
  await build(page, "Play", { head: { type: "progress", duration: 600 } });
  const row = panelOf(page, "Play").locator(".twk-progress");
  const parts = await row.evaluate((r) =>
    [...r.children].map((c) => {
      const b = c.getBoundingClientRect();
      return [
        c.classList[0],
        Math.round(b.width),
        Math.round(b.height),
        Math.round(b.top - r.getBoundingClientRect().top),
      ];
    }),
  );
  // 260px of row: the slider, a 4px gap, and a 32px square
  assert.deepEqual(parts, [
    ["twk-slider-wrap", 224, 32, 0],
    ["twk-progress-btn", 32, 32, 0],
  ]);
  const play = row.locator(".twk-progress-btn"),
    head = () => page.evaluate(() => window.built.Play.params.head);
  await play.click();
  assert.equal(await play.getAttribute("aria-label"), "Pause");
  await page.waitForFunction(() => window.built.Play.params.head > 0.2);
  await page.waitForFunction(() => window.built.Play.params.head === 1);
  assert.equal(await play.getAttribute("aria-label"), "Play", "at the end it stops");
  // From the end a press starts over, and a press on the track mid-play pauses it there.
  await play.click();
  await page.waitForFunction(() => window.built.Play.params.head > 0.1 && window.built.Play.params.head < 0.6);
  const track = await row.locator(".twk-slider").boundingBox();
  await page.mouse.click(track.x + track.width / 2, track.y + track.height / 2);
  assert.equal(await play.getAttribute("aria-label"), "Play");
  assert.equal(await head(), 0.5, "and takes the pressed value");
  await page.waitForTimeout(150);
  assert.equal(await head(), 0.5, "where it stays");
  assert.deepEqual(errors, []);
  await page.close();
});

// WebKit focuses the modal <dialog> on a press that lands on what takes no focus (a list option, a button), where the
// other engines focus nothing; read as focus leaving, that closed the pane under the press and the click fell through.
test("in a modal dialog a press inside an open pane lands: a list option is picked, and a shadow's color opens over its pane", async () => {
  const { page, errors } = await fixture();
  for (const shadow of [false, true]) {
    await page.evaluate(async (shadow) => {
      const { tweaks } = await import("/tweaks/core.js");
      const d = document.createElement("dialog"),
        p = tweaks("Modal", { list: ["alpha", "beta", "gamma"], drop: { type: "shadow" } }, { shadow });
      d.append(p.el);
      document.body.append(d);
      d.showModal();
      await p.ready;
      window.modal = { d, p, root: p.el.shadowRoot || p.el };
      window.panes = () =>
        [d, ...[...d.querySelectorAll(".twk-portal-host")].map((h) => h.shadowRoot)].flatMap((r) => [
          ...r.querySelectorAll(".twk-portal.is-open"),
        ]);
    }, shadow);
    const press = async (handle) => {
      const b = await handle.asElement().boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForTimeout(350); // a pane's opening
    };
    await press(await page.evaluateHandle(() => window.modal.root.querySelector(".twk-select-trigger")));
    await press(await page.evaluateHandle(() => window.panes().at(-1).querySelectorAll(".twk-select-option")[2]));
    assert.equal(
      await page.evaluate(() => window.modal.p.params.list),
      "gamma",
      `the option is picked (shadow: ${shadow})`,
    );
    await press(await page.evaluateHandle(() => window.modal.root.querySelector(".twk-trigger")));
    await press(await page.evaluateHandle(() => window.panes().at(-1).querySelector(".twk-shadow-color")));
    assert.equal(await page.evaluate(() => window.panes().length), 2, `both panes are open (shadow: ${shadow})`);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => window.modal.d.open), true, "and each Escape closed a pane, not the dialog");
    await page.evaluate(() => (window.modal.p.destroy(), window.modal.d.remove()));
  }
  assert.deepEqual(errors, []);
  await page.close();
});

// Chromium drops focus to <body> when a focused node leaves the page, which a pane reads as focus leaving it; an Escape
// the panel takes but doesn't prevent still closes a modal <dialog>; an Enter that blurs a field strands focus.
test("in a modal dialog the keyboard stays put: Delete on a gradient stop, Enter in a pane's field, and the Escapes the panel takes", async () => {
  const { page, errors } = await fixture();
  await page.evaluate(async () => {
    const { tweaks } = await import("/tweaks/core.js");
    const d = document.createElement("dialog"),
      p = tweaks("Keys", {
        fill: "linear-gradient(90deg, #f00 0%, #ff0 33%, #0f0 66%, #00f 100%)",
        at: { type: "point", value: { x: 0, y: 10 } },
        size: { type: "slider", value: 5, min: 0, max: 10, step: 1, hint: "How big" },
      });
    d.append(p.el);
    document.body.append(d);
    d.showModal();
    await p.ready;
    window.k = { d, p, pane: () => d.querySelector(".twk-portal.is-open") };
  });
  const state = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      return { open: k.d.open, pane: !!k.pane(), inPane: !!k.pane()?.contains(a), focus: a.className };
    });
  // a gradient's pane, from the keyboard: focus lands on its selected stop
  await page.evaluate(() => k.p.el.querySelector(".twk-trigger").focus());
  await page.keyboard.press("Enter");
  await page.waitForTimeout(350);
  for (const key of ["Delete", "Backspace"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(50);
    const s = await state();
    assert.ok(s.open && s.pane && s.inPane && /twk-gradient-stop/.test(s.focus), `${key}: ${JSON.stringify(s)}`);
  }
  assert.equal(await page.evaluate(() => k.p.params.fill.match(/%/g).length), 2, "each took a stop");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  // a point's pane: Enter in its x field commits and stays there
  await page.evaluate(() => k.p.el.querySelectorAll(".twk-trigger")[1].click());
  await page.waitForTimeout(350);
  await page.evaluate(() => k.pane().querySelector("input.twk-num").focus());
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("4");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(50);
  let s = await state();
  assert.ok(s.open && s.pane && s.inPane && /twk-num/.test(s.focus), `Enter: ${JSON.stringify(s)}`);
  assert.equal(await page.evaluate(() => k.p.params.at.x), 4);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  // the slider's editor, then its hint, then a pick: each Escape is the panel's alone
  await page.evaluate(() => k.p.el.querySelector(".twk-slider").focus());
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => k.d.open), true, "the editor's Escape left the dialog open");
  await page.evaluate(() => k.p.el.querySelector(".twk-hint").focus());
  await page.waitForTimeout(100);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => k.d.open), true, "the hint's Escape left the dialog open");
  const row = await page.evaluate(() => {
    const b = k.p.el.querySelector(".twk-controls > :last-child").getBoundingClientRect(),
      pb = k.p.el.getBoundingClientRect();
    return { x: pb.left + 3, y: b.top + b.height / 2 };
  });
  await page.mouse.click(row.x, row.y); // a press beside a row picks it
  assert.ok(await page.evaluate(() => !!k.p.el.querySelector(".is-picked")), "a row is picked");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => k.d.open), true, "dropping the pick left the dialog open");
  // what it says is said inside the dialog, where a screen reader still hears it
  await page.evaluate(() => k.p.el.querySelector(".twk-slider").focus());
  await page.keyboard.press("ControlOrMeta+c");
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.querySelector(".twk-sr[role=status]")?.parentNode === k.d), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test("a pane a scroll closes hands focus back to its row without scrolling the page back to it", async () => {
  const { page, errors } = await fixture();
  await build(page, "Scrolls", { tint: "#7c5cff" });
  await page.evaluate(() => {
    const p = window.built.Scrolls;
    document.body.prepend(p.el);
    document.body.style.minHeight = "5000px";
  });
  await page.evaluate(() => window.built.Scrolls.el.querySelector(".twk-trigger").focus());
  await page.keyboard.press("Enter");
  await page.waitForTimeout(350);
  assert.ok(await page.evaluate(() => !!document.querySelector(".twk-portal.is-open")), "the pane opened");
  await page.evaluate(() => window.scrollTo(0, 3000));
  await page.waitForTimeout(150);
  const r = await page.evaluate(() => ({
    y: scrollY,
    open: !!document.querySelector(".twk-portal.is-open"),
    focus: document.activeElement.className,
  }));
  assert.equal(r.open, false, "the scroll closed it");
  assert.match(r.focus, /twk-trigger/, "focus is back on its row");
  assert.equal(r.y, 3000, "and the page stays where it was scrolled to");
  assert.deepEqual(errors, []);
  await page.close();
});

test(
  "in forced colors a list's chosen option and a picked row still show it",
  { skip: ENGINE !== "chromium" }, // forced colors are emulated in Chromium only
  async () => {
    const { page, errors } = await fixture();
    await page.emulateMedia({ forcedColors: "active" });
    await build(page, "Forced", { list: ["alpha", "beta", "gamma"], n: 3 });
    const panel = panelOf(page, "Forced");
    await panel.locator(".twk-select-trigger").click();
    await page.waitForTimeout(350);
    const opts = await page.evaluate(() =>
      [...document.querySelectorAll(".twk-portal.is-open .twk-select-option")].map(
        (o) => getComputedStyle(o).backgroundColor,
      ),
    );
    assert.notEqual(opts[0], opts[1], `the chosen option differs: ${opts}`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    const b = await panel.locator(".twk-controls > :last-child").boundingBox(),
      pb = await panel.boundingBox();
    await page.mouse.click(pb.x + 3, b.y + b.height / 2);
    const edge = await page.evaluate(() =>
      parseFloat(getComputedStyle(document.querySelector(".is-picked"), "::before").borderTopWidth),
    );
    assert.ok(edge > 0, "the picked row's band has edges");
    assert.deepEqual(errors, []);
    await page.close();
  },
);

// The editor's width was counted in ch, and a "." is narrower than a figure: "1.0" opened wider than its pill.
test("a slider's editor opens exactly over its readout's target, its unit kept where it reads, in a pane too", async () => {
  const { page, errors } = await fixture();
  await build(page, "Pill", {
    one: [1, 0, 2, 0.1],
    whole: [5, 0, 10, 1],
    unit: { type: "slider", value: 12.5, unit: "px" },
    ease: { type: "motion", mode: "spring", visualDuration: 0.6, bounce: 0.05 },
  });
  const opensOver = async (row) => {
    const readout = row.locator(".twk-slider-value"),
      text = await readout.boundingBox(),
      unit =
        (await readout.locator(".twk-slider-unit").count()) &&
        (await readout.locator(".twk-slider-unit").boundingBox());
    await readout.click();
    const field = await row.locator(".twk-slider-input").boundingBox(),
      label = await row.locator(".twk-slider-label").textContent();
    // the text, the pill's 6px either side of it, and the 4px of target around the pill
    assert.ok(
      Math.abs(field.width - (text.width + 20)) < 0.5 && Math.abs(field.x - (text.x - 10)) < 0.5,
      `${label}: the readout is ${text.width}px from ${text.x}, its editor ${field.width}px from ${field.x}`,
    );
    // The unit stays where it read, a suffix after the typed figures, so the pill holds just what it shows.
    if (unit) {
      assert.equal(
        await row.locator(".twk-slider-input + .twk-slider-unit").count(),
        1,
        `${label}: the editor keeps its unit`,
      );
      const kept = await row.locator(".twk-slider-input + .twk-slider-unit").boundingBox();
      assert.ok(
        kept &&
          Math.abs(kept.x - unit.x) < 0.5 &&
          Math.abs(kept.width - unit.width) < 0.5 &&
          Math.abs(kept.y - unit.y) < 0.5,
        `${label}: the unit read at ${unit.x},${unit.y} (${unit.width}px), the editor's at ${kept?.x},${kept?.y} (${kept?.width}px)`,
      );
      const pad = await row.locator(".twk-slider-input").evaluate((i) => parseFloat(getComputedStyle(i).paddingRight));
      assert.ok(
        Math.abs(pad - (6 + unit.width)) < 0.5,
        `${label}: the field's text ends where the unit begins (${pad}px)`,
      );
    }
    await page.keyboard.press("Escape");
    assert.equal(
      await row.locator(".twk-slider-input + .twk-slider-unit").count(),
      0,
      `${label}: the suffix goes with the field`,
    );
  };
  // the panel's own rows: the motion row holds its pane's sliders, built and out of sight, until the pane opens
  const inPanel = await panelOf(page, "Pill").locator(".twk-controls > .twk-slider-wrap > .twk-slider").all();
  assert.equal(inPanel.length, 3, "one, whole and unit");
  for (const row of inPanel) await opensOver(row);
  // A pane's sliders too: the portal's box-sizing reset once came after the field's own, and took 20px off it, so a
  // "5%" readout left the field about a pixel for its text.
  await panelOf(page, "Pill").locator(".twk-trigger").click();
  await page.waitForTimeout(400);
  const inPane = await page.locator(".twk-portal.is-open .twk-slider:visible").all();
  assert.equal(inPane.length, 2, "the spring's Duration and Bounce");
  for (const row of inPane) await opensOver(row);
  assert.deepEqual(errors, []);
  await page.close();
});

// A text monitor's reading can be any length: the row keeps its label and cuts the reading with an ellipsis.
test("a text monitor longer than its row keeps its label and ends in an ellipsis, inside the row", async () => {
  const { page, errors } = await fixture();
  await page.evaluate(async () => {
    const { tweaks } = await import("/tweaks/core.js");
    const p = tweaks("Long", {
      status: { type: "monitor", get: () => "GET /api/v2/projects/184/render?quality=high → 504" },
    });
    document.body.append(p.el);
    await p.ready;
  });
  await panelOf(page, "Long").locator(".twk-fps-val", { hasText: "504" }).waitFor();
  const m = await panelOf(page, "Long")
    .locator(".twk-fps")
    .evaluate((row) => {
      const r = row.getBoundingClientRect(),
        label = row.querySelector(".twk-fps-label"),
        val = row.querySelector(".twk-fps-val"),
        v = val.getBoundingClientRect();
      return {
        label: label.getBoundingClientRect().width,
        whole: label.scrollWidth,
        inside: v.left >= r.left && v.right <= r.right,
        cut: val.scrollWidth > val.clientWidth,
        how: getComputedStyle(val).textOverflow,
      };
    });
  assert.ok(m.label > m.whole - 1 && m.whole > 0, `the label is drawn whole: ${m.label}px of ${m.whole}px`);
  assert.deepEqual([m.inside, m.cut, m.how], [true, true, "ellipsis"]);
  assert.deepEqual(errors, []);
  await page.close();
});

// A long label gives way to what the row reads: a color row's swatch and value stay in the row (the trigger never
// shrank below its label's whole width), and a monitor's label shows whole beside a short reading (it was capped at
// half the row with room to spare).
test("a long label stays inside a color row, and shows whole beside a monitor's short reading", async () => {
  const { page, errors } = await fixture();
  const label = "Primary button hover background";
  await build(page, "Labels", {
    [label]: "#7c5cff",
    sky: { type: "color", label, value: "linear-gradient(90deg, #ff0000, #0000ff)" },
    ms: { type: "monitor", label: "Average frame time in ms", value: 16.7 },
  });
  const m = await panelOf(page, "Labels").evaluate((panel) => {
    const out = [...panel.querySelectorAll(".twk-color")].map((row) => {
      const r = row.getBoundingClientRect();
      return Math.max(...[...row.querySelectorAll("*")].map((n) => n.getBoundingClientRect().right)) - r.right;
    });
    const l = panel.querySelector(".twk-fps-label");
    return { out, label: [l.clientWidth, l.scrollWidth] };
  });
  m.out.forEach((d, i) => assert.ok(d <= 0.5, `color row ${i} reaches ${d}px past its row`));
  assert.ok(m.label[1] <= m.label[0], `the monitor's label is whole: ${m.label[0]} of ${m.label[1]}px`);
  assert.deepEqual(errors, []);
  await page.close();
});

test("a long label leaves a text row its field and a button group its buttons, and long sides stay on one line", async () => {
  const { page, errors } = await fixture();
  const label = "Primary button hover background";
  await build(page, "Crowd", {
    t: { type: "text", label, value: "Hello" },
    g: { type: "buttongroup", label, buttons: [{ label: "Reset" }, { label: "Randomize" }] }, // no actions: page.evaluate takes no functions
    s: { type: "sides", label: "Padding", value: "1234px 2345px 3456px 4567px" },
  });
  const m = await panelOf(page, "Crowd").evaluate((panel) => {
    const rows = [...panel.querySelectorAll(".twk-controls > *")],
      past = (row) => {
        const r = row.getBoundingClientRect();
        return Math.max(...[...row.querySelectorAll("*")].map((n) => n.getBoundingClientRect().right)) - r.right;
      },
      sum = panel.querySelector(".twk-sides-sum"),
      lab = rows[2].querySelector(".twk-row-label");
    return {
      field: panel.querySelector(".twk-text").getBoundingClientRect().width,
      past: rows.map(past),
      sumH: sum.getBoundingClientRect().height,
      label: [lab.clientWidth, lab.scrollWidth],
    };
  });
  assert.ok(m.field >= 80, `the text field is ${m.field}px`);
  m.past.forEach((d, i) => assert.ok(d <= 0.5, `row ${i} reaches ${d}px past its row`));
  assert.ok(m.sumH <= 20, `the sides' summary is one line (${m.sumH}px)`);
  assert.ok(m.label[1] <= m.label[0], `the sides' label is whole: ${m.label[0]} of ${m.label[1]}px`);
  assert.deepEqual(errors, []);
  await page.close();
});

// The sliders, the interval's handles, the pads and the sides' places are physical; half a mirror put labels on both
// sides and an interval's "20 – 80" backwards over its handles.
test("in an rtl page the panel and its panes lay out left to right, an interval's readout in its handles' order", async () => {
  const { page, errors } = await fixture();
  await page.evaluate(() => (document.documentElement.dir = "rtl"));
  await build(page, "Rtl", { size: [5, 0, 10, 1], span: [[20, 80], 0, 100, 1], note: "Hi", on: true, tint: "#7c5cff" });
  const m = await panelOf(page, "Rtl").evaluate((panel) => {
    const lefts = [...panel.querySelectorAll(".twk-slider-label, .twk-row-label, .twk-trigger-label")].map(
      (l) => l.getBoundingClientRect().left,
    );
    const v = panel.querySelector(".twk-interval .twk-slider-value"),
      t = v.firstChild,
      range = document.createRange();
    range.setStart(t, 0);
    range.setEnd(t, 2);
    const lo = range.getBoundingClientRect().left;
    range.setStart(t, t.length - 2);
    range.setEnd(t, t.length);
    return { lefts, text: t.data, lo, hi: range.getBoundingClientRect().left, dir: getComputedStyle(panel).direction };
  });
  assert.equal(m.dir, "ltr");
  assert.ok(Math.max(...m.lefts) - Math.min(...m.lefts) < 1, `every label starts at one x: ${m.lefts}`);
  assert.ok(m.lo < m.hi, `"${m.text}": its low end reads first`);
  await panelOf(page, "Rtl").locator(".twk-color .twk-trigger").click();
  await page.waitForTimeout(350);
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.querySelector(".twk-portal.is-open")).direction),
    "ltr",
  );
  assert.deepEqual(errors, []);
  await page.close();
});

test("the presets menu's field and Save button are 28px, as a pane's fields, whatever the font", async () => {
  const { page, errors } = await fixture();
  await build(page, "Kept", { a: 1 }, { persist: "layout-presets" });
  await page.evaluate(() => (document.body.style.fontFamily = "Georgia, serif"));
  await panelOf(page, "Kept").locator(".twk-header [aria-haspopup=dialog]").click();
  await page.waitForTimeout(350);
  const h = await page.evaluate(() =>
    [".twk-presets-input", ".twk-presets-savebtn"].map((s) => document.querySelector(s).getBoundingClientRect().height),
  );
  assert.deepEqual(h, [28, 28]);
  assert.deepEqual(errors, []);
  await page.close();
});

// The grip drags with the primary button only, as the kit's other drags do.
test("a right- or middle-button drag on a text area's grip resizes nothing", async () => {
  const { page, errors } = await fixture();
  await build(page, "Grip", { note: { type: "text", value: "one\ntwo", rows: 3 } });
  const row = panelOf(page, "Grip").locator(".twk-row-multiline");
  const at = await row.evaluate((r) => {
    const b = r.getBoundingClientRect();
    return { x: b.right - 6, y: b.bottom - 6, h: r.querySelector("textarea").offsetHeight };
  });
  for (const button of ["right", "middle"]) {
    await page.mouse.move(at.x, at.y);
    await page.mouse.down({ button });
    await page.mouse.move(at.x, at.y + 60, { steps: 4 });
    await page.mouse.up({ button });
    await page.keyboard.press("Escape");
  }
  assert.equal(await row.evaluate((r) => r.querySelector("textarea").offsetHeight), at.h);
  assert.deepEqual(errors, []);
  await page.close();
});

// A pseudo-element takes no touch-action, so a finger on the drawn grip used to resize for one move and then pan the
// page. Chromium only: it is the engine whose touch input a test can drive.
test(
  "a finger on a text area's grip drags its height, and the page stays put",
  { skip: ENGINE !== "chromium" },
  async () => {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 700 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto(base + "/fixture/fixture.html");
    await page.waitForSelector("body[data-ready]");
    await page.evaluate(async () => {
      const { tweaks } = await import("/tweaks/core.js");
      const p = tweaks("Notes", { note: { type: "text", value: "one\ntwo", rows: 3 } });
      document.body.prepend(p.el);
      document.body.style.minHeight = "3000px";
      await p.ready;
      scrollTo(0, 40);
    });
    const at = await panelOf(page, "Notes")
      .locator(".twk-row-multiline")
      .evaluate((row) => {
        const r = row.getBoundingClientRect();
        return { x: r.right - 13, y: r.bottom - 13, h: row.querySelector("textarea").offsetHeight, top: scrollY };
      });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: at.x, y: at.y + i * 8 }] });
      await page.waitForTimeout(20);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(200);
    const now = await page.evaluate(() => [
      document.querySelector(".twk-row-multiline textarea").offsetHeight,
      scrollY,
    ]);
    assert.deepEqual(now, [at.h + 80, at.top], "80px taller, the page where it was");
    await ctx.close();
  },
);

test("every icon button is at least as wide as it is tall, with its icon in its middle", async () => {
  const { page, errors } = await fixture();
  await build(page, "Icons", {
    size: { type: "point", value: { x: 4, y: 4 }, linked: true },
    pad: { type: "sides", value: 8 },
    head: { type: "progress" },
    fill: "linear-gradient(90deg, #000000, #ff0000 50%, #ffffff)",
  });
  await panelOf(page, "Icons").locator(".twk-color .twk-trigger").click();
  await page.waitForSelector(".twk-color-pop.is-open .twk-gradient-tool");
  await page.waitForTimeout(400); // the pane's scale-in, which would shrink every box in it
  const btns = await page.evaluate(() =>
    [...document.querySelectorAll(".twk-panel button, .twk-portal.is-open button")]
      .filter((b) => b.children.length === 1 && b.firstElementChild instanceof SVGSVGElement && !b.textContent.trim())
      .filter((b) => b.offsetWidth && !b.classList.contains("twk-hint"))
      .map((b) => {
        const r = b.getBoundingClientRect(),
          s = b.firstElementChild.getBoundingClientRect();
        return {
          cls: b.classList[0],
          w: r.width,
          h: r.height,
          dx: s.left + s.width / 2 - (r.left + r.width / 2),
          dy: s.top + s.height / 2 - (r.top + r.height / 2),
        };
      }),
  );
  const kinds = new Set(btns.map((b) => b.cls));
  for (const k of ["twk-toolbar-btn", "twk-sides-link", "twk-progress-btn", "twk-gradient-tool"])
    assert.ok(kinds.has(k), `measured a ${k}`);
  for (const b of btns) {
    assert.ok(b.w >= b.h - 0.01, `${b.cls} is ${b.w}px wide and ${b.h}px tall`);
    assert.ok(Math.abs(b.dx) <= 0.5 && Math.abs(b.dy) <= 0.5, `${b.cls}'s icon sits ${b.dx}, ${b.dy}px off its middle`);
  }
  assert.deepEqual(errors, []);
  await page.close();
});

test("a folder inside a folder keeps the full row width, and a color pane opened there lines up with its row", async () => {
  const { page, errors } = await fixture();
  await build(page, "Nest", {
    top: [1, 0, 2, 0.1],
    outer: { mid: [1, 0, 2, 0.1], inner: { deep: [1, 0, 2, 0.1], tint: "#7c5cff" } },
  });
  const nest = panelOf(page, "Nest");
  const widths = await nest
    .locator(".twk-slider-wrap")
    .evaluateAll((rs) => rs.map((r) => r.getBoundingClientRect().width));
  assert.deepEqual(widths, [260, 260, 260], "a row at every depth is the panel's width less its padding");
  await nest.locator(".twk-color .twk-trigger").click();
  await page.waitForSelector(".twk-color-pop.is-open");
  await page.waitForTimeout(400);
  const [row, pane] = await page.evaluate(() =>
    [window.built.Nest.el.querySelector(".twk-color"), document.querySelector(".twk-color-pop.is-open")].map((n) => {
      const b = n.getBoundingClientRect();
      return [b.left, b.right];
    }),
  );
  assert.ok(
    Math.abs(row[0] - pane[0]) <= 0.5 && Math.abs(row[1] - pane[1]) <= 0.5,
    `row ${row} against its pane ${pane}`,
  );
  assert.deepEqual(errors, []);
  await page.close();
});

test("a floating panel that scrolls pins its header, and the open folder's header under its hairline, a nested one a row lower", async () => {
  const { page, errors } = await open("/fixture/fixture.html", { width: 1280, height: 420 });
  await page.waitForSelector("body[data-ready]");
  const sliders = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`s${i}`, [i, 0, 20, 1]]));
  // long enough to scroll in a 420px window, with a nested folder at its end
  await build(
    page,
    "Pinned",
    { a: sliders, b: sliders, c: { k: [1, 0, 2, 0.1], d: sliders } },
    { floating: { x: 1000, y: 16 } },
  );
  const at = (scroll) =>
    panelOf(page, "Pinned").evaluate(async (p, s) => {
      p.scrollTop = s;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const top = p.getBoundingClientRect().top,
        head = p.querySelector(":scope > .twk-header").getBoundingClientRect(),
        // the folder headers in view below the header, top first
        folders = [...p.querySelectorAll(".twk-folder-header")]
          .map((f) => [f.textContent.trim(), f.getBoundingClientRect().top - top])
          .filter(([, y]) => y >= head.bottom - top - 0.5)
          .sort((a, b) => a[1] - b[1]);
      return { scrolled: p.scrollTop, head: [head.top - top, head.bottom - top], folders };
    }, scroll);
  const rest = await at(0);
  assert.equal(Math.round(rest.head[0]), 0, "the header reaches the panel's top edge");
  const mid = await at(120);
  assert.ok(mid.scrolled > 0, "the panel scrolls");
  assert.deepEqual(mid.head.map(Math.round), rest.head.map(Math.round), "the header stays put");
  assert.equal(mid.folders[0][0], "A", "folder A's header is pinned");
  assert.ok(Math.abs(mid.folders[0][1] - mid.head[1]) <= 0.5, `right under the hairline, at ${mid.folders[0][1]}`);
  // a toolbar-less header is shorter, and its folders pin under it all the same
  await build(page, "Plain", { a: sliders, b: sliders }, { floating: { x: 700, y: 16 }, toolbar: false });
  const plain = await panelOf(page, "Plain").evaluate(async (p) => {
    p.scrollTop = 120;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const head = p.querySelector(":scope > .twk-header").getBoundingClientRect(),
      a = p.querySelector(".twk-folder-header").getBoundingClientRect();
    return [head.height, a.top - head.bottom];
  });
  assert.deepEqual(plain.map(Math.round), [37, 0]);
  const end = await at(1e5);
  assert.deepEqual(
    end.folders.slice(0, 2).map(([t, y]) => [t, Math.round(y - end.head[1])]),
    [
      ["C", 0],
      ["D", 32],
    ],
    "at the end, C pins under the header and its nested D a row lower",
  );
  assert.deepEqual(errors, []);
  await page.close();
});

test("a floating panel follows a header drag, and a click on the header folds it", async () => {
  const { page, errors } = await fixture();
  const panel = panelOf(page, "Float");
  const at = await panel.boundingBox(),
    head = await panel.locator(".twk-header").boundingBox();
  await page.mouse.move(head.x + 20, head.y + head.height / 2);
  await page.mouse.down();
  await page.mouse.move(head.x + 120, head.y + head.height / 2 + 60, { steps: 8 });
  await page.mouse.up();
  const moved = await panel.boundingBox();
  assert.deepEqual([Math.round(moved.x - at.x), Math.round(moved.y - at.y)], [100, 60]);
  const body = panel.locator(".twk-body");
  assert.ok((await body.boundingBox()).height > 0, "the body starts open");
  await panel.locator(".twk-title").click();
  // the body folds away
  await body.evaluate(
    (b) =>
      new Promise((done) => {
        const check = () => (b.getBoundingClientRect().height < 1 ? done() : requestAnimationFrame(check));
        check();
      }),
  );
  assert.deepEqual(errors, []);
  await page.close();
});

// The first drag moves an inline panel under <body>; it must look the same there. The host here themes it three ways
// the lift used to drop: a token on an ancestor, a token and a font through an ancestor selector on the panel, and text
// properties the kit leaves to inheritance. The panel's own theme still layers on top afterwards, and falls back to
// them.
test("a panel lifted by its first drag keeps the host's tokens and type, under its own theme", async () => {
  const { page, errors } = await fixture();
  await page.evaluate(async () => {
    const style = document.createElement("style");
    style.textContent =
      "#lift-host { --twk-accent: rgb(255, 99, 71); font-size: 19px; letter-spacing: 2px; transform: translateZ(0); } #lift-host .twk-panel { --twk-radius: 3px; font-family: Georgia, serif; }";
    const host = document.createElement("div");
    host.id = "lift-host";
    document.head.append(style);
    document.body.append(host);
    const { tweaks } = await import("/tweaks/core.js");
    const p = tweaks("Lift", { x: [1, 0, 2, 0.1] }, { theme: { "--twk-surface": "rgb(51, 0, 0)" } });
    host.append(p.el);
    window.liftPanel = p;
    await p.ready;
  });
  const panel = panelOf(page, "Lift");
  const look = () =>
    panel.evaluate((p) => {
      const s = getComputedStyle(p),
        label = getComputedStyle(p.querySelector(".twk-slider-label"));
      return {
        accent: s.getPropertyValue("--twk-accent").trim(),
        radius: s.getPropertyValue("--twk-radius").trim(),
        surface: s.getPropertyValue("--twk-surface").trim(),
        font: label.fontFamily,
        size: s.fontSize,
        spacing: label.letterSpacing,
      };
    });
  const before = await look();
  assert.deepEqual(
    before,
    {
      accent: "rgb(255, 99, 71)",
      radius: "3px",
      surface: "rgb(51, 0, 0)",
      font: "Georgia, serif",
      size: "19px",
      spacing: "2px",
    },
    "sanity: the host's context reaches the inline panel",
  );
  const head = await panel.locator(".twk-title").boundingBox();
  await page.mouse.move(head.x + 10, head.y + head.height / 2);
  await page.mouse.down();
  await page.mouse.move(head.x + 110, head.y + head.height / 2 + 60, { steps: 8 });
  await page.mouse.up();
  assert.equal(
    await panel.evaluate((p) => p.parentElement === document.body && p.dataset.mode),
    "floating",
    "the drag lifted it under <body>",
  );
  assert.deepEqual(await look(), before, "the lifted panel looks as it did in its slot");
  await page.evaluate(() => window.liftPanel.setTheme({ "--twk-accent": "#00ff00", "--twk-radius": "12px" }));
  const themed = await look();
  assert.deepEqual(
    [themed.accent, themed.radius, themed.font, themed.size],
    ["#00ff00", "12px", before.font, before.size],
    "a later setTheme() still wins on the lifted panel, over the carried values",
  );
  assert.notEqual(themed.surface, before.surface, "and the old theme's surface, which the new one drops, is gone");
  await page.evaluate(() => window.liftPanel.setTheme(null));
  const reverted = await look();
  assert.deepEqual(
    [reverted.accent, reverted.radius],
    ["rgb(255, 99, 71)", "3px"],
    "and a key it drops falls back to the host's value, not the kit's",
  );
  assert.deepEqual(errors, []);
  await page.close();
});

// Read when the file loads, so the tests below register with the rest and --test-name-pattern can pick them.
// every docs page, a new one included
const PAGES = readdirSync(path.join(ROOT, "dist"))
  .filter((f) => f.endsWith(".html"))
  .map((f) => f.slice(0, -5));
for (const viewport of [
  { width: 1280, height: 900 },
  { width: 375, height: 812 },
]) {
  test(`docs pages at ${viewport.width}px: everything inside its panel${viewport.width < 768 ? ", and no sideways scroll" : ""}`, async () => {
    for (const name of PAGES) {
      const { page, errors } = await open(`/${name}.html`, viewport);
      try {
        await page.waitForLoadState("networkidle");
        assert.deepEqual(await spills(page), [], `${name}: content runs out of a panel`);
        if (viewport.width < 768) {
          const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
          assert.ok(scroll <= inner, `${name} scrolls sideways (${scroll}px in ${inner}px)`);
        }
        assert.deepEqual(errors, [], `${name} threw`);
      } finally {
        await page.close();
      }
    }
  });
}

// The reviewer's bleed: #app button / input / span rules restyle a light panel mounted in #app. The same panel built
// with shadow: true matches one under a wrapper that passes down the same inherited text styles without those rules,
// while tokens set on its host theme it and its list pane, which opens styled in its own root.
test("a shadow panel inside a styled #app matches an unstyled one; a light panel there doesn't; its host's tokens theme it", async () => {
  const { page, errors } = await open("/fixture/bleed.html");
  await page.waitForSelector("body[data-ready]");
  await page.waitForFunction(() => window.panels.shadow.el.style.visibility === ""); // its stylesheet applied
  const looks = await page.evaluate(() => {
    const props = [
      "padding-top",
      "text-transform",
      "height",
      "display",
      "line-height",
      "letter-spacing",
      "font-size",
      "width",
    ];
    const panelOf = (p) => p.el.shadowRoot?.querySelector(".twk-panel") || p.el;
    const of = (p) =>
      [...panelOf(p).querySelectorAll("button, input, span")].map((n) =>
        props.map((k) => getComputedStyle(n).getPropertyValue(k)).join(" "),
      );
    const { ref, light, shadow } = window.panels;
    return {
      ref: of(ref),
      light: of(light),
      shadow: of(shadow),
      accent: getComputedStyle(panelOf(shadow)).getPropertyValue("--twk-accent").trim(),
      refAccent: getComputedStyle(panelOf(ref)).getPropertyValue("--twk-accent").trim(),
      radius: getComputedStyle(panelOf(shadow)).borderTopLeftRadius,
    };
  });
  assert.ok(looks.ref.length > 10, "sanity: the panel has buttons, inputs and spans");
  assert.notDeepEqual(looks.light, looks.ref, "the light panel in #app is restyled: the bleed reproduces");
  assert.deepEqual(looks.shadow, looks.ref, "the shadow panel in #app looks like the clean one");
  // A control that measured itself before the styles landed measures again: the switch's pill sits on its On. The
  // measure follows the styles by a frame (a ResizeObserver), so wait for it rather than read the frame between.
  const offBy = () => {
    const r = window.panels.shadow.el.shadowRoot,
      a = r.querySelector(".twk-seg-pill").getBoundingClientRect(),
      b = r.querySelector('.twk-seg-btn[data-active="true"]').getBoundingClientRect();
    return [Math.abs(a.left - b.left), Math.abs(a.width - b.width)];
  };
  await page.waitForFunction(`(${offBy})().every((d) => d <= 2)`, null, { timeout: 2000 }).catch(() => {});
  const pill = await page.evaluate(offBy);
  assert.ok(pill[0] <= 2 && pill[1] <= 2, `the pill is on its segment (off by ${pill})`);
  assert.equal(looks.accent, "rgb(255, 0, 0)", "the host's --twk-accent themes the shadow panel");
  assert.equal(looks.radius, "13px", "and its --twk-radius, a token with a default (3px + the panel's 10px)");
  assert.notEqual(looks.refAccent, "rgb(255, 0, 0)");
  // Its list pane opens in the portal root on <body>, styled like the clean panel's, in #app's accent.
  const pane = async (name) => {
    await page.evaluate((n) => {
      const p = window.panels[n];
      (p.el.shadowRoot || p.el).querySelector(".twk-select-trigger").click();
    }, name);
    await page.waitForTimeout(300);
    const out = await page.evaluate(() => {
      const dd =
        document.querySelector(".twk-select-dropdown.is-open") ||
        document.querySelector(".twk-portal-host")?.shadowRoot.querySelector(".twk-select-dropdown.is-open");
      const r = dd.getBoundingClientRect(),
        b = dd.querySelector("button"),
        cs = getComputedStyle(b);
      return {
        inShadow: dd.getRootNode() !== document,
        w: r.width,
        h: r.height,
        btn: [cs.height, cs.paddingTop, cs.textTransform, cs.fontSize].join(" "),
        bg: getComputedStyle(dd).backgroundColor,
        accent: getComputedStyle(dd).getPropertyValue("--twk-accent").trim(),
      };
    });
    await page.mouse.click(5, 5);
    await page.waitForTimeout(250);
    return out;
  };
  const refPane = await pane("ref"),
    shadowPane = await pane("shadow");
  assert.equal(shadowPane.inShadow, true, "the shadow panel's pane lives in a shadow root");
  assert.deepEqual(
    [shadowPane.w, shadowPane.h, shadowPane.btn, shadowPane.bg],
    [refPane.w, refPane.h, refPane.btn, refPane.bg],
    "and is styled like the clean panel's",
  );
  assert.equal(shadowPane.accent, "rgb(255, 0, 0)", "carrying the host's accent across");
  assert.deepEqual(errors, []);
});

// The :host rules are the kit's own hosts': `hidden` hides a shadow panel, and a page's web component that loads
// tweaks.css to hold a light panel keeps its own :host display, or the browser's when it has none, `hidden` included.
// A @keyframes the page names for the kit comes along whole with the copied rules, so the page's own animation of
// the kit's elements runs in a shadow panel too.
test("hidden hides a shadow panel, a page's component keeps its own :host, and a shadow root gets the page's kit keyframes", async () => {
  const { page, errors } = await open("/fixture/bleed.html");
  await page.waitForSelector("body[data-ready]");
  const r = await page.evaluate(async () => {
    const { tweaks } = await import("/tweaks/core.js");
    const holder = (name, own) =>
      customElements.define(
        name,
        class extends HTMLElement {
          connectedCallback() {
            const root = this.attachShadow({ mode: "open" });
            root.innerHTML = `${own}<link rel="stylesheet" href="/tweaks.css">`;
            root.append(tweaks("In", { a: 1 }).el);
          }
        },
      );
    holder("my-tuner", "<style>:host { display: inline-flex }</style>");
    holder("my-plain", "");
    const tuner = document.createElement("my-tuner"),
      plain = document.createElement("my-plain");
    const tabs = tweaks("Tabs", { t: { type: "tabs", pages: { One: { a: 1 }, Two: { b: 2 } } } }, { shadow: true });
    // out of <body>'s flex, which blockifies
    const wrap = document.createElement("div");
    wrap.append(tuner, plain);
    document.body.append(wrap, tabs.el);
    await tabs.ready;
    await new Promise((f) => setTimeout(f, 300));
    const display = (n) => getComputedStyle(n).display,
      shadow = window.panels.shadow.el;
    const before = [display(tuner), display(plain), display(shadow)];
    plain.hidden = true;
    shadow.hidden = true;
    // a @keyframes block is copied whole with the kit's rules, adopted or linked
    const root = tabs.el.shadowRoot;
    const anim = [...root.adoptedStyleSheets, ...root.styleSheets]
      .flatMap((s) => [...s.cssRules])
      .filter((r) => r instanceof CSSKeyframesRule)
      .map((r) => r.name);
    return { before, after: [display(plain), display(shadow)], anim };
  });
  assert.deepEqual(
    r.before,
    ["inline-flex", "inline", "block"],
    "the components keep their own or the browser's display; the shadow host is a block",
  );
  assert.deepEqual(r.after, ["none", "none"], "hidden hides the plain component and the shadow panel");
  assert.ok(r.anim.includes("twk-page-in"), `the page's keyframes came with the copied rules: ${r.anim}`);
  assert.deepEqual(errors, []);
});

test("a shadow panel's open pane keeps following the page's scheme pin after its host is moved", async () => {
  // Regression: the panel mirrors the page's pin through a MutationObserver, and an open pane copies the panel's through
  // its own. Observers are told in the order they were made, so the panel's must be the older one for the pane's whole
  // life. Made afresh on each reconnect, it ran after the pane's, and the pane stayed one flip behind.
  const { page, errors } = await fixture();
  const r = await page.evaluate(async () => {
    const tick = (ms = 100) => new Promise((f) => setTimeout(f, ms));
    const { tweaks } = await import("/tweaks/core.js");
    const a = document.createElement("div"),
      b = document.createElement("div");
    document.body.append(a, b);
    const p = tweaks("Moved", { tint: "#7c5cff" }, { shadow: true });
    a.append(p.el);
    await p.ready;
    await tick();
    const panel = p.el.shadowRoot.querySelector(".twk-panel");
    panel.querySelector(".twk-trigger").click();
    await tick(300);
    b.append(p.el); // disconnect and reconnect in one task, as a keyed list reorders
    await tick();
    const pane = () => document.querySelector(".twk-portal-host").shadowRoot.querySelector(".twk-portal.is-open");
    const seen = [];
    for (const pin of ["light", "dark", null]) {
      if (pin) document.documentElement.setAttribute("data-twk-scheme", pin);
      else document.documentElement.removeAttribute("data-twk-scheme");
      await tick();
      seen.push([panel.getAttribute("data-twk-scheme"), pane()?.getAttribute("data-twk-scheme")]);
    }
    p.destroy();
    return seen;
  });
  assert.deepEqual(
    r,
    [
      ["light", "light"],
      ["dark", "dark"],
      [null, null],
    ],
    "panel and pane, pinned light, then dark, then unpinned",
  );
  assert.deepEqual(errors, []);
});

test("a scrub whose field leaves the page mid-drag still ends: no line or lit box is left, and the field scrubs again", async () => {
  // Regression: a press's end was heard on the node alone. The pane closing mid-scrub, or destroy(), takes the node out
  // of the document, where it hears neither the lost capture nor the release: the line stayed on <body>, and the field,
  // back with its pane, refused every later press. Escape mid-scrub takes the scrub back instead and leaves the pane
  // open, so the pane is closed here by a click on its row, as a host's code might.
  const { page, errors } = await fixture();
  await page.evaluate(async () => {
    const { tweaks } = await import("/tweaks/core.js");
    const p = (window.scrub = tweaks("Scrub", {
      at: { type: "point", value: { x: 0, y: 0 } },
      n: { type: "number", value: 3 },
    }));
    document.body.append(p.el);
    await p.ready;
  });
  const panel = panelOf(page, "Scrub"),
    dragging = () =>
      page.evaluate(() =>
        [".twk-num-wrap.is-dragging", ".twk-grab-guide"].map((s) => document.querySelectorAll(s).length).join(),
      ),
    x = () => page.evaluate(() => window.scrub.params.at.x);
  const grab = page.locator(".twk-portal.is-open .twk-num-wrap").first();
  const press = async (dx) => {
    const b = await grab.boundingBox();
    await page.mouse.move(b.x + 3, b.y + 3);
    await page.mouse.down();
    await page.mouse.move(b.x + 3 + dx, b.y + 3, { steps: 4 });
  };
  await panel.locator(".twk-trigger").click();
  await page.waitForTimeout(300);
  const spot = await grab.boundingBox();
  const start = await x();
  await press(8);
  assert.equal(await dragging(), "1,1", "the box is lit and the line drawn while it scrubs");
  assert.notEqual(await x(), start);
  await page.keyboard.press("Escape");
  assert.equal(await x(), start, "Escape takes the scrub back");
  assert.equal(await dragging(), "0,0", "and ends it");
  await page.mouse.up();
  assert.ok(await page.locator(".twk-portal.is-open .twk-num-wrap").count(), "with the pane still open");
  await press(8);
  await page.evaluate(() => window.scrub.el.querySelector(".twk-trigger").click());
  await page.waitForTimeout(400); // the pane has faded and left
  await page.mouse.up();
  assert.equal(await dragging(), "0,0", "closed mid-scrub, the drag is over once the press is");
  const before = await x();
  // Reopened from the keyboard under a pointer already parked on the grab: a hover move first would end a stuck press
  // by itself (a move with no buttons down does), so this presses with no move before it.
  await page.mouse.move(spot.x + 3, spot.y + 3);
  await panel.locator(".twk-trigger").focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  const parked = await page.evaluate(
    ([px, py]) => !!document.elementFromPoint(px, py)?.closest(".twk-portal.is-open .twk-num-wrap"),
    [spot.x + 3, spot.y + 3],
  );
  assert.ok(parked, "the pane reopens with the grab under the pointer");
  assert.equal(await dragging(), "0,0", "and nothing of the drag is left");
  await page.mouse.down();
  await page.mouse.move(spot.x + 33, spot.y + 3, { steps: 4 });
  await page.mouse.up();
  assert.notEqual(await x(), before, "and the same field scrubs again");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const b = await panel.locator(".twk-num-wrap").boundingBox();
  await page.mouse.move(b.x + 3, b.y + 3);
  await page.mouse.down();
  await page.mouse.move(b.x + 12, b.y + 3, { steps: 3 });
  await page.evaluate(() => window.scrub.destroy());
  await page.mouse.up();
  assert.equal(await dragging(), "0,0", "destroyed mid-scrub, nothing is left either");
  assert.deepEqual(errors, []);
});

test("a gradient stop dragged off the bar stays when its pane closes or its panel is destroyed mid-drag", async () => {
  // Regression: once a press heard its end on the document, the capture lost to a closing pane ran the drag's end, which
  // read the off-bar handle as dropped and removed its stop: from a pane already gone, and from a panel destroyed.
  const { page, errors } = await fixture();
  await page.evaluate(async () => {
    const { tweaks } = await import("/tweaks/core.js");
    const p = (window.grad = tweaks("Ramp", {
      ramp: "linear-gradient(90deg, #000000, #ff0000 50%, #ffffff)",
    }));
    window.gradChanges = 0;
    p.on(() => window.gradChanges++);
    document.body.append(p.el);
    await p.ready;
  });
  const panel = panelOf(page, "Ramp"),
    stops = () => page.evaluate(() => window.grad.params.ramp.match(/%/g).length), // each stop is written with one
    middle = page.locator(".twk-portal.is-open .twk-gradient-stop").nth(1);
  const open = async () => {
    await panel.locator(".twk-trigger").click();
    await page.waitForTimeout(300);
  };
  const dragOff = async () => {
    const b = await middle.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 4, b.y + b.height / 2 + 80, { steps: 5 });
    assert.equal(
      await middle.getAttribute("data-removing"),
      "true",
      "dragged clear of the bar, the stop shows it would go",
    );
  };
  const changes = () => page.evaluate(() => window.gradChanges);
  await open();
  await dragOff();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.equal(await stops(), 3, "Escape mid-drag keeps the stop");
  assert.equal(await middle.getAttribute("data-removing"), "false", "back on the bar");
  assert.match(await page.evaluate(() => window.grad.params.ramp), /#ff0000 50%/, "where it began");
  // The pane closing under the drag (a click on its row, as a host's code might) ends it too.
  await dragOff();
  const seen = await changes();
  await page.evaluate(() => window.grad.el.querySelector(".twk-trigger").click());
  await page.waitForTimeout(400);
  await page.mouse.up();
  assert.equal(await stops(), 3, "closed mid-drag, the stop stays");
  assert.equal(await changes(), seen, "and sends no change once the pane is closing");
  await open();
  assert.equal(await middle.getAttribute("data-removing"), "false", "it reopens unmarked");
  await dragOff();
  await page.mouse.up();
  assert.equal(await stops(), 2, "a stop dropped off the bar still goes");
  await page.evaluate(() => window.grad.set("ramp", "linear-gradient(90deg, #000000, #ff0000 50%, #ffffff)"));
  await page.waitForTimeout(50);
  await dragOff();
  await page.evaluate(() => window.grad.destroy());
  await page.mouse.up();
  assert.equal(await stops(), 3, "destroyed mid-drag, the stop stays");
  assert.deepEqual(errors, []);
});

// One value often picks between two rows (a fill's color or its gradient). Folding both at once slid the new row up
// over the old one while each was half drawn; they share one place instead, and only the rows below move.
test("a row that hides beside one that shows swaps with it in place, and a third folds in below", async () => {
  const { page, errors } = await fixture();
  const seen = await page.evaluate(async () => {
    const { tweaks } = await import("/tweaks/core.js");
    const when = (v) => (get) => get("kind") === v;
    const p = tweaks("Swap", {
      kind: { type: "segmented", options: ["a", "b"] },
      short: { type: "slider", value: 5, min: 0, max: 10, render: when("a") },
      tall: { type: "text", value: "one", rows: 4, render: when("b") },
      extra: { type: "slider", value: 5, min: 0, max: 10, render: when("b") },
      below: [1, 0, 10, 1],
    });
    document.body.append(p.el);
    await p.ready;
    const rows = [...p.el.querySelector(".twk-controls").children],
      folds = () => rows.flatMap((r) => r.getAnimations().filter((a) => a.effect.target === r)),
      frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      at = () =>
        rows.map((r) => {
          const cs = getComputedStyle(r);
          return cs.display == "none" ? null : { top: Math.round(r.getBoundingClientRect().top), opacity: +cs.opacity };
        }),
      held = () => (folds().forEach((a) => (a.pause(), (a.currentTime = 175))), at()),
      done = async () => (folds().forEach((a) => a.finish()), await frame(), at());
    const out = { start: at() };
    // The fold is a lazy chunk; until it lands a flip only toggles the rows.
    for (;;) {
      p.set("kind", "b");
      if (folds().length) break;
      p.set("kind", "a");
      await new Promise((r) => setTimeout(r, 20));
    }
    out.toB = held();
    out.b = await done();
    p.set("kind", "a");
    out.toA = held();
    out.a = await done();
    p.destroy();
    return out;
  });
  const [, short, , , below] = seen.start;
  for (const [name, mid] of [
    ["out", seen.toB],
    ["back", seen.toA],
  ]) {
    assert.equal(mid[2].top, short.top, `${name}: the two rows share the first one's place`);
    assert.equal(mid[1].top, short.top, `${name}: and neither moves`);
    assert.ok(mid[1].opacity > 0 && mid[1].opacity < 1 && mid[2].opacity > 0 && mid[2].opacity < 1, `${name}: fading`);
    assert.ok(mid[4].top > below.top && mid[4].top < seen.b[4].top, `${name}: the rows below travel between the two`);
  }
  assert.deepEqual(
    [seen.b[1], seen.b[2].top, seen.b[3].top > seen.b[2].top],
    [null, short.top, true],
    "the new row ends where the old one was, the third under it",
  );
  assert.deepEqual(seen.a, seen.start, "and back is where it started");
  assert.deepEqual(errors, []);
  await page.close();
});

// A pane's left, top and width are in its own px, which a CSS zoom on <html> scales again: under zoom 2 a pane opened
// twice as far from its row, 228px below it, and twice as wide.
test("under CSS zoom on the page, a pane opens on its row, as wide as it should be", async () => {
  const { page, errors } = await fixture();
  await page.setViewportSize({ width: 1280, height: 1400 }); // room below the row for the pane at 1.5×, in any font
  await page.evaluate(() => (document.documentElement.style.zoom = "1.5"));
  await build(page, "Zoomed", { tint: "#7c5cff" });
  const trigger = panelOf(page, "Zoomed").locator(".twk-color .twk-trigger");
  await trigger.click();
  await page.waitForTimeout(400);
  const m = await trigger.evaluate((t) => {
    const a = t.getBoundingClientRect(),
      pop = document.querySelector(".twk-portal.is-open"),
      b = pop.getBoundingClientRect();
    const v = visualViewport,
      r = (x) => [x.left, x.top, x.width, x.height].map(Math.round);
    return {
      left: Math.round(b.left - a.left),
      gap: Math.round(pop.dataset.side === "above" ? a.top - b.bottom : b.top - a.bottom),
      ratio: +(b.width / pop.offsetWidth).toFixed(2),
      // for a failure's message: what the engine says, where the two landed, and the pane's own numbers
      why: {
        cz: pop.currentCSSZoom,
        vv: v && [v.offsetLeft, v.offsetTop, v.width, v.height],
        win: [innerWidth, innerHeight],
        row: r(a),
        pane: r(b),
        style: [pop.style.left, pop.style.top],
        side: pop.dataset.side,
      },
    };
  });
  // 6px off its row, zoomed: 9, give or take the rounding of a half pixel
  assert.ok(
    Math.abs(m.left) <= 1 && Math.abs(m.gap - 9) <= 1 && m.ratio === 1.5,
    `on its row, zoomed once: ${JSON.stringify(m)}`,
  );
  assert.deepEqual(errors, []);
  await page.close();
});
