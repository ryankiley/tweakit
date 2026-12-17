/* Getting started: install, import, first panel, reading values. */

export const meta = {
  slug: "getting-started",
  title: "Getting started",
  description: "Install tweakit, import a build, add the styles, and wire your first live parameter panel.",
};

export const intro = `
<p>Tweakit is one npm package with no runtime dependencies. Install it, pick a build,
add the stylesheet, and hand <code>tweaks()</code> a schema.</p>`;

export const examples = [
  {
    title: "Install",
    prose: `<p>From npm. A project with no build step can copy <code>dist/tweaks.js</code>
      and <code>dist/tweaks.css</code> in instead.</p>`,
    code: { lang: "sh", text: `npm install tweakit` },
  },
  {
    title: "Import a build",
    prose: `<p>Two entries share one API. The default is code-split and loads heavy controls on
      first use. <code>/single</code> is one self-contained file, fully synchronous.
      <a href="./imports.html">Sizes and what loads when →</a></p>`,
    code: `
      import { tweaks } from "tweakit";          // heavy controls load on first use
      // or the single-file build: everything inlined, synchronous
      import { tweaks } from "tweakit/single";`,
  },
  {
    title: "Add the styles",
    prose: `<p>The panel’s look is one stylesheet built on <code>--twk-*</code> custom
      properties (see <a href="./theming.html">Theming</a>). Import it through your bundler or
      link the file.</p>`,
    code: `
      import "tweakit/css";   // bundler
      // or:
      // <link rel="stylesheet" href="node_modules/tweakit/dist/tweaks.css" />`,
  },
  {
    id: "first-panel",
    title: "Your first panel",
    prose: `<p><code>tweaks(name, schema)</code> returns the panel synchronously. Append
      <code>panel.el</code> anywhere. Each schema value becomes a control chosen by its shape.</p>`,
    target: `<div class="gs-chip">Tweak me</div>`,
    css: `
      .gs-chip { padding: 26px 40px; border-radius: 18px; background: #7C5CFF; color: #fff;
                 font-weight: 600; font-size: 17px; letter-spacing: -0.01em;
                 box-shadow: 0 12px 40px var(--demo-shadow); }`,
    run: ({ tweaks, mount, target }) => {
      const chip = target.querySelector(".gs-chip");
      const panel = tweaks("Chip", {
        radius: [18, 0, 60, 1],     // [value, min, max, step] → slider
        visible: true,              // → checkbox
        tint: "#7C5CFF",            // → wide-gamut color picker
      });
      mount.append(panel.el);

      panel.on((p) => {
        chip.style.borderRadius = `${p.radius}px`;
        chip.style.background = p.tint;
        chip.style.opacity = p.visible ? 1 : 0.08;
      });
    },
  },
  {
    id: "reading-values",
    title: "Reading values",
    prose: `<p>Live values sit on <code>panel.params</code>, plain properties updated in place.
      <code>panel.on(fn)</code> calls back with the params and the key that changed. Move a
      slider and watch the log.</p>`,
    target: `<pre class="demo-well gs-log">Move a control</pre>`,
    css: `
      .gs-log { width: 100%; padding: 14px 16px; line-height: 1.7; word-break: break-all; align-self: stretch; }`,
    run: ({ tweaks, mount, target }) => {
      const log = target.querySelector(".gs-log");
      const panel = tweaks("State", {
        size: [40, 0, 100, 1],
        speed: 1.5,                 // a bare number works too: slider, 0–1 for a value ≤ 1, else 0–3×value
        mode: ["calm", "wild"],
      });
      mount.append(panel.el);

      const unsubscribe = panel.on((params, changed) => {
        log.textContent =
          `changed: ${changed}\n` + JSON.stringify(params, null, 2);
      });
      // call unsubscribe() to stop listening; panel.params stays live either way
    },
  },
  {
    id: "prompts",
    title: "Ask your coding agent",
    prose: `<p>The quickest way in is to tell your coding agent what you want. It reads
      <a href="./AGENTS.md">AGENTS.md</a>, which ships inside the package, so it matches the
      installed version. Each prompt below copies. The last ends with JSON from the panel’s
      copy button.</p>`,
    code: [
      { label: "Add controls", lang: "text", text: `
        Add a tweakit panel to this card so I can tune its shadow, corner radius and background
        color live. Keep the shadow’s fields in a folder. Bind the values to the card’s styles.` },
      { label: "Tune a motion", lang: "text", text: `
        This hover animation uses a spring. Add a tweakit panel with a motion control for the
        spring and a slider for the hover scale, and drive the animation from the panel’s values.` },
      { label: "Apply copied values", lang: "text", text: `
        These values were copied from a tweakit panel. Apply them as the new defaults in the
        schema in source, and leave the panel in place.

        { "radius": 22, "shadow.blur": 28, "tint": "oklch(72% 0.14 290)" }` },
    ],
  },
];
