/* Color & gradient: the color control (one color or a gradient), the shadow editor, the image input. */

export const meta = {
  slug: "color-and-gradient",
  title: "Color & gradient",
  nav: "Color & gradient",
  description: "The color control (a color or a gradient), the shadow editor and the image picker.",
};

export const intro = `
<p>The color control and the shadow editor share one wide-gamut <strong>OKLCH</strong> picker
with CSS Color 4 gamut mapping.</p>`;

export const examples = [
  {
    id: "color",
    title: "Color",
    prose: `<p>Any hex or CSS color-function string builds one. Type into the row’s field, or
      click the swatch to open the picker. The value keeps the notation you wrote until you pick
      another there (hex, <code>rgb()</code>, <code>hsl()</code>, <code>oklch()</code> and more),
      and P3 colors don’t clip.</p>
      <p>The switch at the top of the picker turns the color into a
      <a href="#ex-gradient">gradient</a>, and <code>gradient: false</code> hides that switch. On the plane,
      ↑/↓ set lightness and ←/→ chroma (⇧ for ×10).</p>`,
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
    prose: `<p>Pick <strong>Linear</strong>, <strong>Radial</strong> or
      <strong>Angular</strong> at the top of a color’s picker for a gradient made from the color,
      or write one in the schema as CSS,
      <code>"linear-gradient(135deg, #f97316, #7c3aed)"</code>. The value is a CSS string for
      <code>background</code>.</p>
      <p>Drag stops along the bar. Double-click it or press + to add one, select one to recolor
      it, and press − or drag it off to remove it. ⇄ flips the gradient. Paste a gradient from
      Figma or devtools into the field or <a href="panel-api.html#ex-copy-paste">onto the picked
      row</a>, or pass one to <code>panel.set()</code>.</p>
      <p>It blends in the picker mode’s color space, which is written into the value
      (<code>linear-gradient(in oklch …)</code>). RGB blends look muddier than OKLCH ones.
      <strong>Easing</strong> softens the edge at each stop. CSS can’t ease a gradient, so the easing is
      written into the value as extra <code>color-mix()</code> stops.</p>
      <p>Pasted CSS is rewritten in the control’s form. A corner such as
      <code>to top right</code> becomes 45°. Stop positions in <code>px</code> or
      <code>calc()</code>, color hints and extra layers are dropped, and <code>var()</code> stops
      or repeating gradients aren’t read.</p>`,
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
    prose: `<p><code>{ type: "shadow" }</code> edits a <code>box-shadow</code> in one popover.
      The value is its fields plus <code>css</code>, a string ready for
      <code>el.style.boxShadow</code>. Write it as fields or as a
      <code>box-shadow</code> string. <code>size</code>, the element’s width in px or
      <code>[width, height]</code>, previews the shadow on that shape, so a large negative spread
      still shows. Drag that preview to move the shadow; Shift keeps it to one axis.</p>`,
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
    prose: `<p><code>{ type: "image" }</code> is a drop zone and file picker. The value is the
      chosen URL or the upload’s data URL. <code>options</code> (URLs, or
      <code>{ value, label }</code>) adds a gallery, and <code>cols</code> sets its tiles per row, up to 6.
      <code>upload: false</code> leaves only the tiles, and <code>clear: false</code> drops the
      Clear button, which sets <code>""</code>.</p>
      <p>Uploads stay in the browser, up to 10 MB (<code>maxSize</code>). Ones longer than 2560px are scaled down (<code>fit</code> sets the limit, and <code>false</code>
      turns it off), and ones over 1.5 MB are re-encoded (a JPEG at <code>quality</code> 0.85). Exif and XMP, GPS included, are
      stripped.</p>`,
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
