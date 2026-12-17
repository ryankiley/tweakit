/* Markup: enhance() and [data-twk] hosts. The examples here are pure HTML: the
 * markup shown IS the markup injected; the page imports tweakit/auto, which enhances it on load. */

export const meta = {
  slug: "markup",
  title: "Markup",
  description: "Markup-driven panels: enhance() upgrades [data-twk] HTML into live controls, no JavaScript required.",
};

export const intro = `
<p>Write <code>[data-twk]</code> markup and <code>enhance()</code> turns each host into a
live control in place. Importing <code>tweakit</code> binds nothing.
<code>tweakit/auto</code>, the same API, runs <code>enhance(document)</code> once the page
has parsed. This page imports it, so the first three examples are plain HTML with no script.</p>`;

export const examples = [
  {
    id: "static-panel",
    title: "A static panel shell",
    prose: `<p>A <code>.twk-panel</code> shell around <code>[data-twk]</code> hosts becomes a
      full panel, with a collapsible header and the copy and reset toolbar. Each control
      writes its live value back to its host’s <code>data-value</code>. <code>data-key</code>
      names the control in copied JSON and stands in for a missing <code>data-label</code>;
      without it, the label is the key.</p>`,
    html: `
      <div class="twk-panel" data-mode="inline" style="max-width: 300px">
        <div class="twk-header"><span class="twk-title">Static</span></div>
        <div class="twk-controls">
          <div data-twk="slider" data-label="Blur" data-value="12" data-min="0" data-max="40" data-unit="px"></div>
          <div data-twk="checkbox" data-label="Visible" data-checked="true"></div>
          <div data-twk="list" data-label="Blend" data-options="normal, multiply, screen" data-value="normal"></div>
        </div>
      </div>`,
  },
  {
    id: "heavy-markup",
    title: "Heavy controls from markup",
    prose: `<p>A control’s options become <code>data-*</code> attributes, and lazy controls
      load on demand as they do from a schema. Markup builds <code>slider</code>, <code>number</code>,
      <code>checkbox</code> (a radio grid with <code>data-options</code>),
      <code>radiogrid</code> (or <code>segmented</code>), <code>list</code>, <code>text</code>, <code>color</code>,
      <code>image</code>, <code>button</code>, <code>buttongroup</code>,
      <code>separator</code>, <code>interval</code>, <code>spring</code>,
      <code>cubicbezier</code>, <code>motion</code>, <code>shadow</code>, <code>sides</code>, <code>point</code>, <code>progress</code>, <code>plot</code>,
      <code>monitor</code> and <code>fpsgraph</code>, plus the <code>folder</code> below.
      An <code>image</code> with <code>data-options</code>, a comma list of URLs, is a gallery.
      A <code>color</code>’s <code>data-value</code> may be a CSS gradient;
      <code>data-gradient="false"</code> keeps it to one color. <code>tabs</code> is panel-only,
      so a host naming it is left alone.</p>`,
    html: `
      <div class="twk-panel" data-mode="inline" style="max-width: 300px">
        <div class="twk-header"><span class="twk-title">Heavy</span></div>
        <div class="twk-controls">
          <div data-twk="color" data-label="Tint" data-value="#7C5CFF"></div>
          <div data-twk="spring" data-label="Motion" data-stiffness="220" data-damping="18" data-mass="1"></div>
          <div data-twk="point" data-label="Offset" data-components="X,Y" data-value="0,0" data-min="-50" data-max="50" data-pad="true"></div>
          <div data-twk="interval" data-label="Band" data-value="30,70" data-min="0" data-max="100" data-step="1"></div>
        </div>
      </div>`,
  },
  {
    id: "bare-hosts",
    title: "Bare hosts, anywhere",
    prose: `<p>Hosts don’t need a panel shell. A <code>[data-twk]</code> div anywhere in a
      layout enhances in place, with <code>data-hint</code> as its ⓘ tooltip.
      <code>data-twk="folder"</code> wraps its children in a collapsible group.</p>`,
    html: `
      <div style="max-width: 300px">
        <div data-twk="folder" data-label="Inline anywhere">
          <div data-twk="slider" data-label="Speed" data-value="1.5" data-min="0" data-max="3" data-step="0.1"
               data-hint="Just a div in the page"></div>
          <div data-twk="radiogrid" data-label="Size" data-options="S, M, L, XL" data-cols="2" data-value="M"></div>
        </div>
      </div>`,
  },
  {
    id: "change-event",
    title: "Listening for changes",
    prose: `<p>Every edit writes the host’s <code>data-value</code> and dispatches a bubbling
      <code>twk:change</code> event with <code>{ key, value }</code> in <code>detail</code>.
      <code>key</code> is the host’s <code>data-key</code>, or its label. One listener on an
      ancestor hears every control under it. The host keeps its handle at
      <code>host._tw.ctrl</code>. <code>get()</code> reads the value, and <code>set(v)</code>
      writes one through the same path, so <code>data-value</code> and the event follow.
      Drag the slider, then press the button.</p>`,
    target: `
      <div class="mk-change">
        <div class="twk-panel" data-mode="inline" style="max-width: 300px">
          <div class="twk-header"><span class="twk-title">Observed</span></div>
          <div class="twk-controls">
            <div data-twk="slider" data-key="blur" data-value="12" data-min="0" data-max="40" data-step="1"></div>
          </div>
        </div>
        <button class="demo-btn mk-set" type="button">host._tw.ctrl.set(random)</button>
        <pre class="demo-well mk-log">Change something</pre>
      </div>`,
    css: `
      .mk-change { display: flex; flex-direction: column; gap: 12px; width: 100%; align-self: stretch; }
      .mk-log { white-space: pre; }`,
    noMount: true,
    noCaption: true,
    run: ({ enhance, target }) => {
      const log = target.querySelector(".mk-log");
      target.addEventListener("twk:change", (e) => {
        log.textContent = e.detail.key + " → " + JSON.stringify(e.detail.value) + "  (data-value=" + e.target.dataset.value + ")";
      });
      enhance(target).then(() => {
        const host = target.querySelector("[data-twk]");
        target.querySelector(".mk-set").addEventListener("click", () => host._tw.ctrl.set(Math.round(Math.random() * 40)));
      });
    },
  },
  {
    title: "Binding on load, or yourself",
    prose: `<p><code>tweakit/auto</code> covers the document as it parsed. Without it, call
      <code>enhance()</code>, which binds the whole document. For markup added later (a modal,
      a CMS block), call it on the new root; the root counts if it is a host itself. Live hosts
      are skipped, so calling it again is safe. With the single-file build and no bundler, put
      the call in your module script: <code>import { enhance } from "./tweaks.js"; enhance();</code></p>`,
    code: `
      import "tweakit/auto";   // binds the page's [data-twk] hosts once it has parsed

      // or, from tweakit or tweakit/single:
      import { enhance } from "tweakit";

      await enhance();         // the whole document
      modal.innerHTML = controlsMarkup;
      await enhance(modal);    // resolves once any lazy modules have loaded`,
  },
];
