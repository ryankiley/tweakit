/* Markup: enhance() and [data-twk] hosts. The examples here are pure HTML: the
 * markup shown IS the markup injected; the page imports tweakit/auto, which enhances it on load. */

export const meta = {
  slug: "markup",
  title: "Markup",
  description: "enhance() turns [data-twk] HTML into controls, and tweakit/auto calls it for you.",
};

export const intro = `
<p><code>enhance()</code> turns each <code>[data-twk]</code> host into a control in place. <code>tweakit/auto</code> runs <code>enhance(document)</code> once the page has parsed. Importing <code>tweakit</code> alone binds nothing. This page imports <code>tweakit/auto</code>,
so the first three examples are plain HTML.</p>`;

export const examples = [
  {
    id: "static-panel",
    title: "A static panel shell",
    prose: `<p>A <code>.twk-panel</code> shell around hosts becomes a full panel, header and
      toolbar included. Each control writes its value back to its host’s
      <code>data-value</code>. <code>data-key</code> names it in copied JSON. A missing <code>data-label</code> falls back to
      the key, and a missing key to the label.</p>`,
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
    prose: `<p>Markup builds <code>slider</code>, <code>number</code>, <code>interval</code>,
      <code>sides</code>, <code>point</code>, <code>checkbox</code>, <code>text</code>, <code>list</code>,
      <code>radiogrid</code>, <code>segmented</code>, <code>color</code>, <code>shadow</code>,
      <code>image</code>, <code>motion</code>, <code>spring</code>, <code>cubicbezier</code>,
      <code>progress</code>, <code>plot</code>, <code>monitor</code>, <code>fpsgraph</code>,
      <code>button</code>, <code>buttongroup</code> and <code>separator</code>, plus the
      <code>folder</code> below. <code>tabs</code> is panel-only. Options become <code>data-*</code> attributes, and lazy controls load on demand. An
      <code>image</code> with <code>data-options</code>, a comma list of URLs, is a gallery. A
      <code>color</code>’s <code>data-value</code> may be a gradient;
      <code>data-gradient="false"</code> keeps it to one color.</p>`,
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
    title: "Hosts without a panel",
    prose: `<p>A host works without a panel shell, anywhere in a layout. <code>data-hint</code> gives it an
      ⓘ tooltip. <code>data-twk="folder"</code> wraps its children in a collapsible
      group.</p>`,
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
    prose: `<p>Every edit dispatches a bubbling <code>twk:change</code> with
      <code>{ key, value }</code> in <code>detail</code>, so one listener on an ancestor hears
      every control under it. <code>key</code> is the host’s <code>data-key</code> or label.
      The control’s handle, <code>host._tw.ctrl</code>, has <code>get()</code> and
      <code>set(v)</code>; a set updates <code>data-value</code> and fires the event too.</p>`,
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
    title: "When to call enhance()",
    prose: `<p><code>tweakit/auto</code> binds the document once it has parsed. Without it, call
      <code>enhance()</code>. For markup added later, such as a modal, call
      <code>enhance(root)</code> on the new root. Hosts already bound are skipped, so calling it again is safe. With the single-file build and no bundler, call it from your module script:
      <code>import { enhance } from "./tweaks.js"; enhance();</code></p>`,
    code: `
      import "tweakit/auto";   // binds the page's [data-twk] hosts once it has parsed

      // or, from tweakit or tweakit/single:
      import { enhance } from "tweakit";

      await enhance();         // the whole document
      modal.innerHTML = controlsMarkup;
      await enhance(modal);    // resolves once any lazy modules have loaded`,
  },
];
