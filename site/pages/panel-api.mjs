/* The panel API: events, set/reset, conditional controls, undo, presets, floating, teardown. */

export const meta = {
  slug: "panel-api",
  title: "The panel API",
  nav: "Panel API",
  description: "Everything tweaks() returns: events, programmatic set/reset, conditional controls, undo/redo, presets and floating panels.",
};

export const intro = `
<p><code>tweaks()</code> returns synchronously: <code>panel.el</code> to mount,
<code>panel.params</code> for live values, and the methods on this page. On the
code-split build, lazy controls build behind
<a href="./imports.html#ex-ready"><code>panel.ready</code></a>.</p>`;

export const examples = [
  {
    id: "events",
    title: "Events",
    prose: `<p><code>panel.on(fn)</code> fires on every change with the params bag and the
      changed key, and returns an unsubscribe function.
      Move things and watch the feed.</p>`,
    target: `<pre class="demo-well pa-log">Change something</pre>`,
    css: `
      .pa-log { width: 100%; align-self: stretch; padding: 14px 16px; line-height: 1.8; }`,
    run: ({ tweaks, mount, target }) => {
      const log = target.querySelector(".pa-log");
      const lines = [];
      const panel = tweaks("Events", {
        radius: [12, 0, 40, 1],
        mode: ["calm", "wild"],
        armed: false,
      });
      mount.append(panel.el);

      panel.on((p, changed) => {
        lines.unshift(changed ? `${changed} → ${JSON.stringify(p[changed])}` : "(reset)");
        log.textContent = lines.slice(0, 8).join("\n");
      });
    },
  },
  {
    id: "set-reset",
    title: "set, setMany, changes & reset",
    prose: `<p><code>panel.set(key, value)</code> moves a control from code. Your listeners
      fire and the UI follows. <code>panel.setMany({ key: v, "folder.child": w })</code>
      applies a flat map as one change and notifies once. Pass <code>{ silent: true }</code>
      last to <code>set</code>, <code>setMany</code> or <code>fromJSON</code> to skip your
      <code>on()</code> listeners, for mirroring a change the host already made. Conditional
      controls, persistence and undo still follow it.</p>
      <p><code>panel.reset()</code> restores every default, as the toolbar’s reset button does.
      <code>panel.reset("card")</code> resets one folder, tab page or control.
      <code>panel.randomize()</code> rolls every slider, list and color in one undo step, or
      one folder’s with a path. To reset a single control, double-click its label, hold it on
      touch, or press ⌥+Backspace inside it (on a folder’s header, the whole folder). On a
      slider, hold the readout instead.</p>
      <p><code>panel.changes()</code> returns every value off its default as a flat map. Paste
      that to bake tuned values into source, or ⇧-click the toolbar’s copy button to copy it.
      <code>panel.setName(name)</code> retitles the panel. Saved values and presets stay keyed
      by the name it was built with.</p>`,
    target: `
      <div class="demo-remote">
        <div class="pa-tile"></div>
        <div class="demo-remote-row">
          <button class="demo-btn pa-shuffle" type="button">panel.setMany(…)</button>
          <button class="demo-btn pa-restore" type="button">panel.reset()</button>
        </div>
      </div>`,
    css: `
      .pa-tile { width: 120px; height: 120px; border-radius: 18px; background: oklch(0.65 0.2 260);
                 transition: background 0.15s, transform 0.2s; }`,
    run: ({ tweaks, mount, target }) => {
      const tile = target.querySelector(".pa-tile");
      const panel = tweaks("Remote", {
        hue: [260, 0, 360, 1],
        lift: [0, 0, 40, 1],
        randomize: { action: () => { panel.randomize(); } },
      });
      mount.append(panel.el);

      const apply = (p) => {
        tile.style.background = `oklch(0.65 0.2 ${p.hue})`;
        tile.style.transform = `translateY(${-p.lift}px)`;
      };
      panel.on(apply);
      apply(panel.params);

      target.querySelector(".pa-shuffle").addEventListener("click", () => {
        panel.setMany({ hue: Math.round(Math.random() * 360), lift: Math.round(Math.random() * 40) });
      });
      target.querySelector(".pa-restore").addEventListener("click", () => panel.reset());
    },
  },
  {
    id: "copy-paste",
    title: "Copy & paste",
    prose: `<p>Pick a row or folder by pressing in the panel’s side padding beside it (it
      fills), then press ⌘C (Ctrl on Windows and Linux). Pick another and press ⌘V. A folder
      pastes into its own keys, so two folders with the same keys trade values. Try it: pick
      Key, ⌘C, pick Fill, ⌘V.</p>
      <p>A paste is one undo step, saved like any <code>fromJSON</code> load. A value lands
      only on a control of its type, such as a color on a color; if none fits, the pick flashes
      red. With nothing picked, the keys act on the focused row. Escape or a press elsewhere
      drops the pick. In a text field, or with text selected, the keys stay the browser’s.</p>`,
    target: `<div class="cp-stage"><div class="cp-light"></div><div class="cp-light"></div></div>`,
    css: `
      .cp-stage { display: flex; align-items: center; justify-content: center; gap: 36px; min-height: 140px; }
      .cp-light { border-radius: 50%; transition: width 0.15s, height 0.15s, background 0.15s, filter 0.15s; }`,
    run: ({ tweaks, mount, target }) => {
      const lights = target.querySelectorAll(".cp-light");
      const light = (hue, size, soft) => ({ hue: [hue, 0, 360, 1], size: [size, 40, 120, 1], soft: [soft, 0, 30, 1] });
      const panel = tweaks("Lights", { key: light(40, 96, 4), fill: light(220, 60, 18) });
      mount.append(panel.el);

      const paint = (el, l) => {
        el.style.width = el.style.height = `${l.size}px`;
        el.style.background = `oklch(0.78 0.14 ${l.hue})`;
        el.style.filter = `blur(${l.soft}px)`;
      };
      const apply = (p) => { paint(lights[0], p.key); paint(lights[1], p.fill); };
      panel.on(apply);
      apply(panel.params);
    },
  },
  {
    id: "save-load",
    title: "Save & load state",
    prose: `<p><code>panel.toJSON()</code> returns every value <strong>plus</strong> UI
      state (which folders are closed, which tab is open) as a plain object, apart from
      presets. Store it anywhere: a file, a URL, a server. <code>panel.fromJSON(state)</code>
      restores it and skips unknown paths. A partial state works too:
      <code>panel.fromJSON({ ui: { folders: { shadow: true } } })</code> right after
      <code>tweaks()</code> starts that folder closed. Tweak, collapse the folder,
      <strong>Save</strong>, change more, then <strong>Load</strong>.</p>`,
    target: `
      <div class="pa-save">
        <div class="pa-save-row">
          <button class="demo-btn pa-do-save" type="button">panel.toJSON()</button>
          <button class="demo-btn pa-do-load" type="button">panel.fromJSON(…)</button>
        </div>
        <pre class="demo-well pa-state">Save to capture state</pre>
      </div>`,
    css: `
      .pa-save { display: flex; flex-direction: column; gap: 10px; width: 100%; align-self: stretch; }
      .pa-save-row { display: flex; flex-wrap: wrap; gap: 8px; }
      .pa-state { font-size: 11px; max-height: 180px; overflow: auto; }`,
    run: ({ tweaks, mount, target }) => {
      const out = target.querySelector(".pa-state");
      let saved = null;
      const panel = tweaks("Card", {
        blur: [12, 0, 40, 1],
        accent: "#7C5CFF",
        shadow: {
          radius: [16, 0, 64, 1],
          opacity: [0.4, 0, 1, 0.05],
        },
      });
      mount.append(panel.el);

      target.querySelector(".pa-do-save").addEventListener("click", () => {
        saved = panel.toJSON();
        out.textContent = JSON.stringify(saved, null, 2);
      });
      target.querySelector(".pa-do-load").addEventListener("click", () => {
        if (saved) panel.fromJSON(saved);
      });
    },
  },
  {
    id: "conditional",
    title: "render, disabled & hint",
    prose: `<p>Any <code>{ type }</code> control takes <code>render</code>, a predicate that
      shows or hides the row by other values; <code>disabled</code>, a flag or predicate that
      grays it out; and <code>hint</code>, a tooltip behind an ⓘ. Flip Glow and watch the
      other two rows.</p>`,
    target: `<div class="pa-chip">Glow me</div>`,
    css: `
      .pa-chip { display: grid; place-items: center; width: 130px; height: 130px; border-radius: 20px;
                 background: #26262b; color: #ededed; font-weight: 600; transition: box-shadow 0.2s; }`,
    run: ({ tweaks, mount, target }) => {
      const chip = target.querySelector(".pa-chip");
      const panel = tweaks("Conditional", {
        glow: false,
        color: { type: "color", value: "#7C5CFF",
                 render: (get) => get("glow"),          // hidden until glow is on
                 hint: "Only rendered while glow is on" },
        strength: { type: "slider", value: 36, min: 0, max: 90, unit: "px",
                    disabled: (get) => !get("glow") },  // grayed out instead
      });
      mount.append(panel.el);

      const apply = (p) => {
        chip.style.boxShadow = p.glow ? `0 0 ${p.strength}px ${p.color}` : "none";
      };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
    },
  },
  {
    id: "undo",
    title: "Undo & redo",
    prose: `<p>With <code>{ undo: true }</code> the panel keeps a history. ⌘Z and ⇧⌘Z (Ctrl on
      Windows and Linux) work while the panel is hovered or focused, so the page’s own undo is
      left alone. A drag is one step. <code>panel.undo()</code> and <code>panel.redo()</code>
      drive it from code.</p>`,
    target: `
      <div class="demo-remote">
        <div class="ud-card"></div>
        <div class="demo-remote-row">
          <button class="demo-btn ud-undo-btn" type="button">⌘Z undo</button>
          <button class="demo-btn ud-redo-btn" type="button">⇧⌘Z redo</button>
        </div>
      </div>`,
    css: `
      .ud-card { width: 160px; height: 100px; border-radius: 18px; background: #7C5CFF;
                 transition: width 0.15s, border-radius 0.15s; }`,
    run: ({ tweaks, mount, target }) => {
      const card = target.querySelector(".ud-card");
      const panel = tweaks("History", {
        width: [160, 60, 260, 1],
        round: [18, 0, 50, 1],
      }, { undo: true });
      mount.append(panel.el);

      const apply = (p) => {
        card.style.width = `${p.width}px`;
        card.style.borderRadius = `${p.round}px`;
      };
      panel.on(apply);
      apply(panel.params);

      target.querySelector(".ud-undo-btn").addEventListener("click", () => panel.undo());
      target.querySelector(".ud-redo-btn").addEventListener("click", () => panel.redo());
    },
  },
  {
    id: "presets",
    title: "Persistence & presets",
    prose: `<p><code>{ persist: "key" }</code> saves values, and a floated panel’s position,
      to localStorage. Reload this page and the panel comes back as you left it; a second tab
      follows the first’s saves. It also adds a presets menu to the toolbar, which
      <code>savePreset</code>, <code>loadPreset</code>, <code>deletePreset</code> and
      <code>presets()</code> drive from code. <code>presets: false</code> keeps the saving
      without the menu.</p>
      <p>A control with <code>persist: false</code> opens on its schema value every load, for a
      “playing” toggle that should start off. Uploaded images go to IndexedDB under the same
      key and are back by <code>panel.ready</code>.</p>`,
    target: `
      <div class="demo-remote">
        <div class="ps-tile"></div>
        <div class="demo-remote-row">
          <button class="demo-btn ps-save" type="button">savePreset("mine")</button>
          <button class="demo-btn ps-load" type="button">loadPreset("mine")</button>
        </div>
        <div class="ps-note">&nbsp;</div>
      </div>`,
    css: `
      .ps-tile { width: 120px; height: 120px; border-radius: 18px; background: oklch(0.6 0.18 260);
                 transition: all 0.15s; }
      .ps-note { font-size: 12px; color: var(--demo-faint); min-height: 1em; }`,
    run: ({ tweaks, mount, target }) => {
      const tile = target.querySelector(".ps-tile");
      const note = target.querySelector(".ps-note");
      const panel = tweaks("Presets", {
        hue: [260, 0, 360, 1],
        size: [120, 40, 190, 1],
      }, { persist: "tweakit-docs" });
      mount.append(panel.el);

      const apply = (p) => {
        tile.style.background = `oklch(0.6 0.18 ${p.hue})`;
        tile.style.width = `${p.size}px`;
        tile.style.height = `${p.size}px`;
      };
      panel.on(apply);
      apply(panel.params);

      target.querySelector(".ps-save").addEventListener("click", () => {
        panel.savePreset("mine");
        note.textContent = `presets: ${panel.presets().join(", ")}`;
      });
      target.querySelector(".ps-load").addEventListener("click", () => {
        note.textContent = panel.loadPreset("mine") ? "loaded “mine”" : "no preset saved yet";
      });
    },
  },
  {
    id: "floating",
    title: "Floating & draggable",
    prose: `<p>Every panel drags by its header and lifts into a floating layer on the first
      drag; <code>draggable: false</code> pins it. <code>floating: true</code> or
      <code>{ x, y }</code> starts it floated, inset <code>x</code> and <code>y</code> px from
      the top-left. A floating panel stops at the bottom of the window and scrolls, with its
      header and the open folder’s header pinned. A click on the header outside the toolbar
      folds the panel. With the title focused, ⌥+arrows move it 10px (⇧: 50px), and Escape
      mid-drag puts it back.</p>
      <p>Editor panes and the presets menu drag by their edge, so you can move one off what it
      covers. In a pane’s field, Escape restores what you typed over, and a second Escape
      closes the pane. Escapes the panel handles stop at the document, so <code>window</code>
      listeners don’t see them.</p>
      <p>Placement, z-index and shadow are plain <code>.twk-panel</code> rules, so a class of
      yours loaded after the stylesheet overrides them. Use <code>top</code>,
      <code>right</code> and <code>left</code> for the inset, <code>--twk-float-gap</code> for
      the gap at the bottom, or <code>max-height</code> for the cap.</p>`,
    target: `<button class="demo-btn fl-spawn" type="button">Spawn a floating panel</button>`,
    noMount: true,
    run: ({ tweaks, target }) => {
      const btn = target.querySelector(".fl-spawn");
      let floater = null;
      btn.addEventListener("click", () => {
        if (floater) { floater.el.remove(); floater = null; btn.textContent = "Spawn a floating panel"; return; }
        floater = tweaks("Floating", {
          note: "Drag my header",
          hue: [280, 0, 360, 1],
        }, { floating: { x: 24, y: 96 } });
        document.body.append(floater.el);
        btn.textContent = "Dismiss it";
      });
    },
  },
  {
    id: "destroy",
    title: "Teardown",
    prose: `<p><code>panel.destroy()</code> removes the panel, releases every global listener
      and closes any open popover; the API goes inert. Call it when the host view
      unmounts.</p>`,
  },
  {
    title: "Standalone controls",
    prose: `<p>For one control outside a panel, such as a slider in your own settings form,
      <code>mountControl(host, value, opts)</code> builds it from any schema value into your
      element and returns <code>{ el, set, get, destroy, ready }</code>. There’s no params
      bag. <code>onChange</code> gets the value, and <code>set()</code> calls it too.
      <code>label: ""</code> drops the label when your page has its own.</p>
      <p><code>createColorPicker({ value, mode, onChange })</code> is the picker body alone,
      for a swatch of your own. Append <code>el</code> anywhere, call <code>reflow()</code>
      after showing it, and read <code>get()</code> in the mode’s notation. A native
      <code>&lt;input type="color"&gt;</code> takes only hex, so feed it from
      <code>mode: "hex"</code>. On the code-split build, both fill in their <code>el</code>
      behind <code>ready</code>.</p>`,
    code: `
      import { mountControl, createColorPicker } from "tweakit";

      const blur = mountControl(form, [12, 0, 40, 1], {
        key: "blur", label: "",                      // the form already labels it
        onChange: (v) => card.style.filter = "blur(" + v + "px)",
      });
      blur.set(20);                                   // moves the slider AND runs onChange

      const picker = createColorPicker({
        value: "oklch(0.7 0.15 200)", mode: "oklch",
        onChange: (c) => swatch.style.background = c,
      });
      myPopover.append(picker.el);
      swatch.addEventListener("click", () => { openPopover(); picker.reflow(); });`,
  },
  {
    title: "The rest of the options",
    prose: `<p>The full third argument, for reference:</p>
      <table>
        <tr><th>Option</th><th>Does</th></tr>
        <tr><td><code>theme</code></td><td>token overrides; see <a href="./theming.html">Theming</a></td></tr>
        <tr><td><code>persist</code></td><td>localStorage key (or <code>true</code> to key by panel name); enables presets</td></tr>
        <tr><td><code>presets</code></td><td><code>false</code> keeps <code>persist</code>’s saving without the Presets menu</td></tr>
        <tr><td><code>floating</code></td><td>start floated: <code>true</code> or <code>{ x, y }</code></td></tr>
        <tr><td><code>draggable</code></td><td>header dragging, on by default; <code>false</code> pins</td></tr>
        <tr><td><code>toolbar</code></td><td><code>false</code> for a bare panel (no copy / reset / presets)</td></tr>
        <tr><td><code>undo</code></td><td>debounced undo/redo history</td></tr>
        <tr><td><code>onReset</code></td><td>replace the default reset behavior</td></tr>
        <tr><td><code>strings</code></td><td>the words it shows and says, by key, over the English defaults; see below</td></tr>
        <tr><td><code>shadow</code></td><td><code>true</code> builds the panel in a shadow root, out of reach of page CSS such as <code>#app button { … }</code>; see below</td></tr>
      </table>`,
  },
  {
    id: "strings",
    title: "Its words",
    prose: `<p>Every word a panel shows or announces has a key in <code>strings</code>, with
      its English default in the <code>Strings</code> type. Pass the ones you want to translate
      or rename. A key with a <code>{placeholder}</code> takes a string using it, or a function
      of the values for plurals. <code>mountControl</code>, <code>createColorPicker</code> and
      <code>enhance(root, { strings })</code> take it too.</p>`,
    code: `
      tweaks("Réglages", schema, { strings: {
        presets: "Préréglages", reset: "Réinitialiser",
        presetSaved: "Préréglage {name} enregistré",
        pasted: (v) => (v.n === 1 ? "1 valeur collée" : \`\${v.n} valeurs collées\`),
      } });`,
  },
  {
    id: "shadow",
    title: "Shielded from page CSS",
    prose: `<p>Page rules aimed through a wrapper, such as
      <code>#app button { padding: 20px }</code> or a <code>.prose</code> container, reach a
      panel’s buttons and fields. <code>shadow: true</code> builds the panel in a shadow root,
      and its panes in a second one on <code>&lt;body&gt;</code>, out of their reach.
      <code>panel.el</code> is then a <code>&lt;twk-host&gt;</code>; append it as usual. It still
      inherits font size, color and direction. Theme it with <code>--twk-*</code> tokens on the
      host (<code>.twk-host { --twk-radius: 4px }</code>) or with <code>theme</code>; your rules
      for the kit’s classes carry over too. Its styles come from the page’s
      <code>tweakit/css</code>, or else from <code>tweaks.css</code> beside the module or the
      URL in <code>shadow: { href }</code>. <code>mountControl</code> and
      <code>createColorPicker</code> take <code>shadow</code> too.</p>`,
  },
];
