/* Numbers: slider, number, interval, point. */

export const meta = {
  slug: "numbers",
  title: "Numbers",
  description: "Slider, number field, interval, box sides and point.",
};

export const intro = `
<p>Sliders are in core. The others here load on first use.</p>`;

export const examples = [
  {
    id: "slider",
    title: "Slider",
    prose: `<p><code>[value, min, max, step]</code>, or <code>{ type: "slider" }</code> for
      options. Arrow keys step it (⇧ for coarse), and a click on the readout types a value;
      in that field ↑ and ↓ step it too, and Escape puts back the value it opened with.
      A slider with seven or fewer steps snaps to them and draws a line at each. <code>soft: true</code> lets a typed or set
      value pass <code>min</code>/<code>max</code>, and <code>unit: "px"</code> labels the
      readout.</p>
      <p>A default stays as written, even off the step grid, until moved. Then a tick on the
      track marks where it was.</p>`,
    target: `<div class="num-tile"></div>`,
    css: `
      .num-tile { width: 132px; height: 132px; background: #7C5CFF;
                  box-shadow: 0 18px 46px -10px color-mix(in oklab, #7C5CFF 55%, transparent),
                              inset 0 1px 0 rgba(255, 255, 255, 0.32);
                  will-change: border-radius, transform; }`,
    run: ({ tweaks, mount, target }) => {
      const tile = target.querySelector(".num-tile");
      const panel = tweaks("Slider", {
        radius: { type: "slider", value: 16, min: 0, max: 66, step: 1, unit: "px" },   // continuous: smooth square → circle; reads "16 px"
        size: [4, 2, 6, 1],           // ≤7 stops: snaps, shows rule lines
      });
      mount.append(panel.el);

      const apply = (p) => {
        tile.style.borderRadius = `${p.radius}px`;
        tile.style.transform = `scale(${0.55 + p.size * 0.11})`;
      };
      panel.on(apply);
      apply(panel.params);
    },
  },
  {
    id: "slider-format",
    title: "Formatted readout",
    prose: `<p><code>format</code> turns the value into readout text and <code>parse</code>
      turns typed text back (return <code>NaN</code> to reject it). The param stays a number.
      Here the readout is a clock.</p>`,
    target: `<div class="num-clock">7:30 AM</div>`,
    css: `
      .num-clock { display: grid; place-items: center; width: 200px; height: 120px; border-radius: 18px;
                   background: #7C5CFF; color: #fff; font-weight: 600; font-size: 28px;
                   font-variant-numeric: tabular-nums; box-shadow: 0 14px 44px var(--demo-shadow); }`,
    run: ({ tweaks, mount, target }) => {
      const face = target.querySelector(".num-clock");
      // Minutes of the day as a clock, and a typed clock back to minutes. Text that
      // isn't a clock like the readout's is NaN, which leaves the slider where it was.
      const clock = (m) => {
        const h = Math.floor(m / 60) % 24;
        return (h % 12 || 12) + ":" + String(m % 60).padStart(2, "0") + (h < 12 ? " AM" : " PM");
      };
      const unclock = (text) => {
        const [hm, ap] = text.trim().toUpperCase().split(" ");
        const [h, m] = hm.split(":").map(Number);
        if (!(h >= 1 && h <= 12 && m >= 0 && m < 60) || (ap !== "AM" && ap !== "PM")) return NaN;
        return ((h % 12) + (ap === "PM" ? 12 : 0)) * 60 + m;
      };
      const panel = tweaks("Formatted", {
        time: { type: "slider", value: 450, min: 0, max: 1425, step: 15, format: clock, parse: unclock },
      });
      mount.append(panel.el);

      const apply = (p) => { face.textContent = clock(p.time); };
      panel.on(apply);
      apply(panel.params);
    },
  },
  {
    id: "number",
    title: "Number",
    prose: `<p><code>{ type: "number" }</code> is a field with a grab handle. Drag it (⇧ ×10,
      ⌥ ×0.1), click to type, or press ↑/↓. <code>min</code>, <code>max</code>,
      <code>soft</code> and <code>unit</code> work as on a slider, and without <code>min</code> and <code>max</code> it’s unbounded.</p>`,
    target: `<div class="num-rotor"><div class="num-rotor-card">12°</div></div>`,
    css: `
      .num-rotor { display: grid; place-items: center; width: 200px; height: 200px; }
      .num-rotor-card { display: grid; place-items: center; width: 120px; height: 120px; border-radius: 18px;
                        background: #7C5CFF; color: #fff; font-weight: 600; font-size: 18px;
                        transform: rotate(12deg); box-shadow: 0 14px 44px var(--demo-shadow); }`,
    run: ({ tweaks, mount, target }) => {
      const card = target.querySelector(".num-rotor-card");
      const panel = tweaks("Number", {
        angle: { type: "number", value: 12, min: -180, max: 180, step: 1, unit: "°" },
      });
      mount.append(panel.el);

      const apply = (p) => {
        card.style.transform = `rotate(${p.angle}deg)`;
        card.textContent = `${p.angle}°`;
      };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params)); // number loads lazily
    },
  },
  {
    id: "interval",
    title: "Interval",
    prose: `<p>Two handles, <code>[[lo, hi], min, max, step?]</code>, giving
      <code>[lo, hi]</code>. Drag an end, or the band to move both. <code>unit</code> labels
      it.</p>`,
    target: `<div class="num-bars"></div>`,
    css: `
      .num-bars { display: flex; align-items: flex-end; gap: 4px; width: 100%; height: 160px; padding: 0 6px; }
      .num-bar { flex: 1; min-width: 3px; border-radius: 3px 3px 0 0; background: var(--demo-bar);
                 transition: background 0.15s; }
      .num-bar-hot { background: #7C5CFF; }`,
    run: ({ tweaks, mount, target }) => {
      const strip = target.querySelector(".num-bars");
      const heights = Array.from({ length: 28 }, (_, i) => 12 + 84 * Math.abs(Math.sin(i * 0.6 + 1)));
      const bars = heights.map((h) => {
        const b = document.createElement("div");
        b.className = "num-bar";
        b.style.height = `${h}%`;
        strip.append(b);
        return b;
      });
      const panel = tweaks("Interval", {
        band: [[30, 70], 0, 100, 1],   // [[lo, hi], min, max, step]
      });
      mount.append(panel.el);

      const apply = (p) => bars.forEach((b, i) =>
        b.classList.toggle("num-bar-hot", heights[i] >= p.band[0] && heights[i] <= p.band[1]));
      panel.on(apply);
      panel.ready.then(() => apply(panel.params)); // interval loads lazily
    },
  },
  {
    id: "sides",
    title: "Box sides",
    prose: `<p><code>{ type: "sides" }</code> edits padding, margin, border width or, with
      <code>corners: true</code>, a radius. One number sets all four until you unlink it for four fields in CSS order. The param is the four numbers plus a ready
      <code>css</code> string. Write the value as a number, <code>[vertical, horizontal]</code>,
      four numbers, or CSS like <code>"1rem 2rem"</code>, whose unit it keeps unless
      <code>unit</code> is set.</p>`,
    target: `<div class="sd-card"><div class="sd-inner">Card</div></div>`,
    css: `
      .sd-card { display: inline-block; padding: 12px; background: #7C5CFF; transition: border-radius 0.1s; }
      .sd-inner { padding: 14px 22px; font-size: 13px; font-weight: 500; color: #1b1b1b; background: var(--demo-fill); transition: border-radius 0.1s; }`,
    run: ({ tweaks, mount, target }) => {
      const card = target.querySelector(".sd-card");
      const inner = target.querySelector(".sd-inner");
      const panel = tweaks("Box", {
        radius: { type: "sides", value: 16, corners: true, max: 48 },
      });
      mount.append(panel.el);

      const apply = (p) => {
        card.style.borderRadius = p.radius.css;
        // The inner card stays concentric: each corner 12px (the padding) less.
        const less = (n) => Math.max(0, n - 12);
        inner.style.borderRadius = p.radius.css.replace(/[\d.]+/g, less);
      };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
    },
  },
  {
    id: "point",
    title: "Point",
    prose: `<p>A field per component plus a 2D pad for the first two (<code>pad: false</code>
      hides it). The param maps keys to values. +Y is up, and <code>invertY: true</code> flips it
      for screen coordinates. <code>linked</code> adds a lock that keeps the components’
      proportion.</p>`,
    target: `<div class="num-field"><div class="num-dot"></div></div>`,
    css: `
      .num-field { position: relative; width: 220px; height: 220px; border-radius: 16px;
                   background: var(--demo-fill-soft); border: 1px solid var(--demo-line);
                   background-image: linear-gradient(var(--demo-grid) 1px, transparent 1px),
                                     linear-gradient(90deg, var(--demo-grid) 1px, transparent 1px);
                   background-size: 22px 22px; }
      .num-dot { position: absolute; left: 50%; top: 50%; width: 18px; height: 18px; margin: -9px;
                 border-radius: 9px; background: #7C5CFF; box-shadow: 0 0 24px #7C5CFF; }`,
    run: ({ tweaks, mount, target }) => {
      const dot = target.querySelector(".num-dot");
      const panel = tweaks("Point", {
        offset: { type: "point", components: [
          { key: "x", label: "X", value: 0, min: -1, max: 1, step: 0.01 },
          { key: "y", label: "Y", value: 0, min: -1, max: 1, step: 0.01 },
        ] },
        size: { type: "point", linked: true, pad: false, components: [
          { key: "w", label: "W", value: 36, min: 6, max: 120, step: 1 },
          { key: "h", label: "H", value: 18, min: 6, max: 120, step: 1 },
        ] },
      });
      mount.append(panel.el);

      const apply = (p) => {
        dot.style.left = `${50 + p.offset.x * 45}%`;
        dot.style.top = `${50 + p.offset.y * 45}%`;
        dot.style.width = `${p.size.w}px`;
        dot.style.height = `${p.size.h}px`;
        dot.style.margin = `${-p.size.h / 2}px ${-p.size.w / 2}px`;
      };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params)); // point loads lazily
    },
  },
];
