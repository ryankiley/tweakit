/* Monitors: monitor (readout + sparkline) and fpsgraph. */

export const meta = {
  slug: "monitors",
  title: "Monitors",
  description: "Read-only controls: live value readouts with sparkline graphs, and the FPS meter under real load.",
};

export const intro = `
<p>A monitor watches a value instead of editing it. Give it a <code>get</code> function,
or a static <code>value</code>, and it polls. A number draws a scrolling graph;
<code>graph: false</code> shows text instead.</p>`;

export const examples = [
  {
    id: "monitor",
    title: "Monitor",
    prose: `<p>Two monitors over one noisy sine. <code>min</code> and <code>max</code> frame
      the graph, <code>interval</code> sets the poll rate in ms, and <code>decimals</code> trims
      the readout. <code>view: "graph"</code> or <code>"text"</code> forces one form for any
      value, and <code>rows</code> makes the text form a scrolling log of the last <em>n</em>
      values.</p>`,
    run: ({ tweaks, mount }) => {
      const signal = () => Math.sin(Date.now() / 600) * 50 + (Math.random() - 0.5) * 12;
      const panel = tweaks("Monitor", {
        wave: { type: "monitor", get: signal, min: -70, max: 70 },
        value: { type: "monitor", get: signal, graph: false, decimals: 1, interval: 250 },
      });
      mount.append(panel.el);
    },
  },
  {
    id: "fpsgraph",
    title: "FPS graph",
    prose: `<p><code>{ type: "fpsgraph" }</code> measures the page’s real frame rate, with no
      <code>get</code>. The slider adds blurred, spinning tiles to load the page. Push it up and
      the trace dips; pull it back and it recovers.</p>`,
    target: `<div class="fps-field"></div>`,
    css: `
      .fps-field { display: flex; flex-wrap: wrap; gap: 6px; align-content: flex-start;
                   width: 100%; min-height: 170px; max-height: 220px; overflow: hidden; }
      .fps-tile { width: 22px; height: 22px; border-radius: 5px; background: linear-gradient(135deg, #7C5CFF, #ff8a5b);
                  filter: blur(2px); animation: fps-spin 1.1s linear infinite; }
      @keyframes fps-spin { to { transform: rotate(360deg) scale(0.8); } }`,
    run: ({ tweaks, mount, target }) => {
      const field = target.querySelector(".fps-field");
      const panel = tweaks("FPS", {
        fps: { type: "fpsgraph", label: "FPS" },
        load: [0, 0, 400, 20],     // number of spinning tiles
      });
      mount.append(panel.el);

      const apply = (p) => {
        while (field.children.length > p.load) field.lastChild.remove();
        while (field.children.length < p.load) {
          const tile = document.createElement("div");
          tile.className = "fps-tile";
          tile.style.animationDelay = `${(field.children.length * 53) % 1100}ms`;
          field.append(tile);
        }
      };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
    },
  },
];
