/* Imports: the two builds, panel.ready semantics, and the package exports map. */

export const meta = {
  slug: "imports",
  title: "The two builds",
  nav: "The two builds",
  description: "Single-file vs code-split: how the two tweakit entries load, what panel.ready means, and which to pick.",
};

export const intro = `
<p>One source tree, two builds, one API. They differ only in <em>when</em> heavy
controls exist.</p>
<table>
  <tr><th>Entry</th><th>Size</th><th>Loading</th></tr>
  <tr><td><code>tweakit</code></td><td>{{size-split}} gzip</td><td>code-split; the color engine and heavy controls load on first use</td></tr>
  <tr><td><code>tweakit/single</code></td><td>{{size-single}} gzip</td><td>single file; every control inlined, synchronous</td></tr>
  <tr><td><code>tweakit/auto</code></td><td>{{size-split}} gzip</td><td>the code-split entry, plus <code>enhance(document)</code> once the page has parsed</td></tr>
  <tr><td><code>tweakit/css</code></td><td>{{size-css}} gzip</td><td>the stylesheet for either build; add it to either figure for the full weight</td></tr>
</table>
<p>The default suits an app. A user who never opens a picker never downloads the color
engine. Pick <code>/single</code> for one file to drop in, or to have every control built when
<code>tweaks()</code> returns. Only <code>tweakit/auto</code> and the stylesheet act on the
page when imported, so a bundler drops an import your production code never calls.</p>`;

export const examples = [
  {
    id: "ready",
    title: "panel.ready",
    prose: `<p><code>tweaks()</code> returns synchronously on both builds, with the element,
      params and methods live at once. On the split build, a panel that needs lazy modules is
      an empty frame until <code>panel.ready</code> resolves, then builds its controls. On the
      single-file build, <code>ready</code> resolves at once. On either build, a panel that
      persists an image control resolves <code>ready</code> once its stored images are back.
      The stamp shows how long the lazy path took here, with the chunks preloaded.</p>`,
    target: `<code class="im-stamp">…</code>`,
    css: `
      .im-stamp { font-size: 13px; color: var(--demo-muted); background: var(--demo-fill);
                  border: 1px solid var(--demo-line); border-radius: 8px; padding: 8px 14px; }`,
    run: ({ tweaks, mount, target }) => {
      const stamp = target.querySelector(".im-stamp");
      const t0 = performance.now();
      const panel = tweaks("Ready", {
        motion: { type: "spring", stiffness: 220, damping: 18, mass: 1 }, // lazy here
        speed: [1, 0, 3, 0.1],                                            // built-in
      });
      mount.append(panel.el);   // the shell mounts now; controls build at ready

      panel.ready.then(() => {
        stamp.textContent = `panel.ready resolved in ${Math.round(performance.now() - t0)} ms`;
      });
    },
  },
  {
    title: "What loads when",
    prose: `<p>On the split build, these types load the first time any panel or
      <code>[data-twk]</code> host uses them, and are synchronous after that.</p>
      <ul>
        <li><strong>color engine</strong>: <code>color</code> and <code>shadow</code></li>
        <li><strong>numeric fields</strong>: <code>number</code>, also behind the boxed fields of spring, point, cubicbezier, motion, shadow and the color channels</li>
        <li><strong>one module each</strong>: <code>interval</code>, <code>sides</code>, <code>spring</code>, <code>cubicbezier</code>,
          <code>point</code>, <code>plot</code>, <code>image</code>, <code>tabs</code>, <code>progress</code></li>
        <li><strong>monitors</strong>: <code>monitor</code> and <code>fpsgraph</code>, in one module</li>
        <li><strong>motion</strong>: <code>motion</code>, plus its two editors, <code>spring</code> and <code>cubicbezier</code></li>
      </ul>
      <p>Everything else (<code>slider</code>, <code>text</code>, <code>checkbox</code>, <code>list</code>,
      <code>radiogrid</code>, <code>button</code>, <code>buttongroup</code>, <code>folder</code>,
      <code>separator</code>) is in core and always synchronous.</p>`,
  },
  {
    title: "The exports map",
    prose: `<p>Every entry point, each with its types.</p>`,
    code: `
      import { tweaks, enhance, mountControl, createColorPicker } from "tweakit";          // code-split
      import { tweaks, enhance, mountControl, createColorPicker } from "tweakit/single";   // single-file build
      import { tweaks, enhance, mountControl, createColorPicker } from "tweakit/auto";     // code-split, binds [data-twk] on load
      import "tweakit/css";                                                                                          // panel styles

      import type { Schema, Panel, PanelState, Theme, TweaksOptions, MotionValue, ShadowValue } from "tweakit";`,
  },
];
