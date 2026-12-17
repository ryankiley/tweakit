/* Color & gradient: the color control (one color or a gradient), the shadow editor, the image input. */

export const meta = {
  slug: "color-and-gradient",
  title: "Color & gradient",
  nav: "Color & gradient",
  description: "The color control (a color or a gradient), the shadow editor and the image picker, live.",
};

export const intro = `
<p>The color picker is wide-gamut <strong>OKLCH</strong> with CSS Color 4 gamut mapping.
It backs the color control, for one color or a gradient, and the shadow editor. Every control
here is lazy, so on the code-split build its module loads the first time a schema asks for
it.</p>`;

export const examples = [
  {
    id: "color",
    title: "Color",
    prose: `<p>Any hex or CSS color-function string builds one. Type or paste a color into
      the row’s field, or click the swatch or label to open the picker. The picker works in
      OKLCH and can emit hex, <code>rgb()</code>, <code>hsl()</code>, <code>oklch()</code> and
      other wide-gamut notations. The value keeps the notation you wrote until you switch it
      there. P3 colors survive without clipping.</p>
      <p>The top of the picker switches between <strong>Solid</strong> and a
      <a href="#ex-gradient">gradient</a> made from the color. <code>gradient: false</code>
      hides the switch.</p>
      <p>The picker works from the keyboard. Tab to the plane and use ↑/↓ for lightness and
      ←/→ for chroma (⇧ for ×10). The hue and alpha strips are sliders, and the channel fields
      type or arrow-step. Escape mid-drag puts the color back.</p>`,
    css: `
      #ex-color .ex-live { min-height: 200px; transition: background 0.1s; }`,
    run: ({ tweaks, mount }) => {
      const panel = tweaks("Color", {
        tint: "#7C5CFF",   // or { type: "color", value: "oklch(0.65 0.24 295)" }
      });
      mount.append(panel.el);

      const stage = mount.parentElement;   // the box behind the panel
      const apply = (p) => { stage.style.background = p.tint; };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
    },
  },
  {
    id: "gradient",
    title: "Gradient",
    prose: `<p>A gradient is the color control’s other form. Pick <strong>Linear</strong>,
      <strong>Radial</strong> or <strong>Angular</strong> (CSS’s conic) in the picker to make one
      from the color, fading to clear. Or write one in the schema as CSS,
      <code>"linear-gradient(135deg, #f97316, #7c3aed)"</code>. Either way the value is a CSS
      string, ready for <code>background</code>.</p>
      <p>Drag stops along the bar, or Tab to one and nudge it with the arrow keys. Double-click
      the bar or press + to add a stop. Select one to recolor it, and press − or Delete, or drag
      it off the bar, to remove it (two is the minimum). Linear takes an angle, angular an angle
      and a center, radial a center. ⇄ flips the gradient.</p>
      <p>Paste a gradient from Figma or devtools into the field, or
      <a href="panel-api.html#ex-copy-paste">onto the picked row</a>, and it becomes the value.
      <code>panel.set()</code> takes the same string. Switch to <strong>Solid</strong> and the
      selected stop’s color stays. Switch back and the gradient returns, unless you changed the
      color meanwhile.</p>
      <p>The ramp blends in the picker mode’s color space. OKLCH stays perceptually even; RGB
      blends through sRGB and looks muddier. The space is written into the value
      (<code>linear-gradient(in oklch …)</code>), so the CSS matches the preview.</p>
      <p><strong>Easing</strong>, beside the mode, softens the edge a straight blend leaves at
      each stop, most visible in a fade to transparent. Browsers can’t ease a gradient, so the
      value carries the curve as extra <code>color-mix()</code> stops, which read back as the
      easing.</p>
      <p>Gradient CSS is rewritten in the control’s own form, with the blend space named and
      every stop at a percentage. A corner such as <code>to top right</code> becomes 45°. Stop
      positions in <code>px</code> or <code>calc()</code>, color hints and extra layers are
      dropped. A <code>var()</code> stop or a repeating gradient isn’t read.</p>`,
    css: `
      #ex-gradient .ex-live { min-height: 200px; transition: background 0.15s; }`,
    run: ({ tweaks, mount }) => {
      const panel = tweaks("Gradient", {
        ramp: "linear-gradient(135deg, oklch(0.72 0.19 25), oklch(0.86 0.17 95) 50%, oklch(0.72 0.16 280))",
      });
      mount.append(panel.el);

      // The value is the gradient as the editor draws it: its kind and angle, its blend space, its
      // easing expanded. The box behind the panel is the picker's preview.
      const stage = mount.parentElement;
      const apply = (p) => { stage.style.background = p.ramp; };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
    },
  },
  {
    id: "shadow",
    title: "Shadow",
    prose: `<p><code>{ type: "shadow" }</code> edits a <code>box-shadow</code> in one popover:
      offset, blur, spread, inset and color. The value is those fields plus <code>css</code>,
      so <code>el.style.boxShadow = p.lift.css</code> is all the wiring. Write it as fields or
      as a <code>box-shadow</code> string.</p>
      <p>Give <code>size</code>, the shadowed element’s width in px or
      <code>[width, height]</code> (<code>data-size="440,440"</code> in markup), and the preview
      draws the shadow on that shape, scaled to fit. A large negative spread made for a 440px
      plate then still shows. Without <code>size</code>, the preview is a 64px card that grows
      only as far as the shadow needs.</p>`,
    target: `<div class="sh-card">Card</div>`,
    css: `
      .sh-card { display: grid; place-items: center; width: 150px; height: 100px; border-radius: 18px;
                 background: var(--demo-fill); border: 1px solid var(--demo-line); font-weight: 500;
                 transition: box-shadow 0.15s; }`,
    run: ({ tweaks, mount, target }) => {
      const card = target.querySelector(".sh-card");
      const panel = tweaks("Shadow", {
        lift: {
          type: "shadow", y: 12, blur: 32, spread: -4, color: "rgb(124 92 255 / 0.35)",
          // or the line above as value: "0 12px 32px -4px #7c5cff59"
          size: [150, 100],   // the card's, so the pane previews the shadow on it
        },
      });
      mount.append(panel.el);

      const apply = (p) => { card.style.boxShadow = p.lift.css; };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
    },
  },
  {
    id: "image",
    title: "Image",
    prose: `<p><code>{ type: "image" }</code> is a drop zone and file picker in one row; the
      value is a data URL. Give it <code>options</code> (URLs, or <code>{ value, label }</code>)
      for a gallery. The row then opens a pane of tiles, with the upload below them and Clear,
      which sets the value to <code>""</code>. <code>upload: false</code> leaves only the tiles,
      <code>clear: false</code> drops Clear, and <code>cols</code> sets the tiles per row, up to
      6.</p>
      <p>Uploads stay in the browser, up to 10 MB (<code>maxSize</code>, in bytes). One longer
      than 2560px is scaled down (<code>fit</code>, in px, or <code>false</code> to keep the
      size). One over 1.5 MB is re-encoded: a JPEG at <code>quality</code> 0.85, anything else
      as PNG if that’s 1.5 MB or less, else JPEG, or WebP when it has transparency. GIFs, SVGs
      and animated images are kept as they are. JPEGs and PNGs lose their Exif and XMP, GPS
      included, but an Ultra HDR photo keeps its gain map.</p>`,
    target: `<div class="img-tile"><span>Pick a photo, or drop one on the control →</span></div>`,
    css: `
      .img-tile { display: grid; place-items: center; width: 220px; height: 170px; border-radius: 16px;
                  background-color: var(--demo-fill-soft); background-size: cover; background-position: center;
                  background-repeat: no-repeat; background-origin: border-box; /* cover the border too, so no wrapped edge shows */
                  border: 1px solid var(--demo-line); }
      .img-tile span { max-width: 18ch; text-align: center; font-size: 12.5px; color: var(--demo-faint); }`,
    run: ({ tweaks, mount, target }) => {
      const tile = target.querySelector(".img-tile");
      const panel = tweaks("Image", {
        photo: {
          type: "image",
          value: "./photos/dunes.webp",
          options: [
            { value: "./photos/dunes.webp", label: "Dunes" },
            { value: "./photos/lake.webp", label: "Lake" },
            { value: "./photos/balloons.webp", label: "Balloons" },
            { value: "./photos/moss.webp", label: "Moss" },
            { value: "./photos/coast.webp", label: "Coast" },
            { value: "./photos/ice.webp", label: "Ice" },
          ],
        },
      });
      mount.append(panel.el);

      const apply = (p) => {
        tile.style.backgroundImage = p.photo ? `url(${p.photo})` : "none";
        tile.querySelector("span").style.opacity = p.photo ? 0 : 1;
      };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
    },
  },
];
