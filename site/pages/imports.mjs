/* Imports: the two builds, panel.ready semantics, and the package exports map. */

export const meta = {
  slug: "imports",
  title: "The two builds",
  nav: "The two builds",
  description: "Code-split or single-file: how each tweakit build loads, and what panel.ready means.",
};

export const intro = `
<p>Two builds, one API. They differ only in <em>when</em> heavy controls load.</p>
<table>
  <tr><th>Entry</th><th>Size</th><th>Loading</th></tr>
  <tr><td><code>tweakit</code></td><td>{{size-split}} gzip</td><td>code-split; heavy controls load on first use</td></tr>
  <tr><td><code>tweakit/single</code></td><td>{{size-single}} gzip</td><td>one file, every control inlined</td></tr>
  <tr><td><code>tweakit/auto</code></td><td>{{size-split}} gzip</td><td>code-split, plus <code>enhance(document)</code> on load</td></tr>
  <tr><td><code>tweakit/css</code></td><td>{{size-css}} gzip</td><td>the stylesheet, for either build</td></tr>
</table>
<p>The default suits an app, since a user who never opens a picker never downloads the
color engine. Pick <code>/single</code> for one file to drop in, with every control built when
<code>tweaks()</code> returns. Only <code>tweakit/auto</code> and the stylesheet act on import,
so a bundler drops an import your production code never calls.</p>`;

export const examples = [
  {
    id: "ready",
    title: "panel.ready",
    prose: `<p><code>tweaks()</code> returns synchronously on both builds, with the element, params
      and methods live. On the split build, a panel that needs lazy modules is an empty frame until
      <code>panel.ready</code> resolves. On the single-file build, <code>ready</code> resolves at
      once. A panel that persists an image control also waits for its stored images.</p>`,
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
    prose: `<p>On the split build, these load the first time a panel or <code>[data-twk]</code>
      host uses them: <code>color</code>, <code>shadow</code>, <code>number</code>,
      <code>interval</code>, <code>sides</code>, <code>point</code>, <code>spring</code>,
      <code>cubicbezier</code>, <code>motion</code>, <code>progress</code>, <code>plot</code>,
      <code>image</code>, <code>tabs</code>, <code>monitor</code> and <code>fpsgraph</code>.
      <code>color</code> and <code>shadow</code> share the color engine, and <code>motion</code>
      brings <code>spring</code> and <code>cubicbezier</code>. Everything else is in core and
      always synchronous.</p>`,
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
