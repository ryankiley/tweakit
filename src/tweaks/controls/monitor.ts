// ── Monitor + FPS graph — live sparkline / readout. Lazy; registers both types.
import { el, txt, clamp, blade, json, registerControl, words, lifeOf } from "../shared.js";
import type { Meta } from "../schema.js";

// heavy.ts's svgEl, kept as its own three lines: importing it would load the heavy chunk for a panel that only watches.
const NS = "http://www.w3.org/2000/svg";
const svgPart = (tag: string, cls: string) => {
  const n = document.createElementNS(NS, tag);
  n.setAttribute("class", cls);
  return n;
};

// ── Monitor — a number as a sparkline or a readout, a string as a buffer of the last few values; read on an interval
// or, `perFrame` (the FPS graph), once per animation frame. ──
function createMonitor(meta: Meta, perFrame = false) {
  const get: (now?: number) => unknown = typeof meta.get === "function" ? meta.get : () => meta.value;
  // NaN would make setInterval a 0 ms busy-poll, and so would 2³¹ ms or more, which timers wrap round to about 0
  const interval = clamp(Number.isFinite(+meta.interval) ? +meta.interval : 200, 30, 2 ** 31 - 1);
  let probe: unknown;
  try {
    probe = get();
  } catch {}
  const isNum = typeof probe === "number";
  const graph = meta.view === "graph" || (isNum && meta.graph !== false && meta.view !== "text" && meta.rows == null);

  const wrap = el("div", "twk-fps twk-monitor");
  const val = txt("span", "twk-fps-val", "—");
  wrap.append(txt("span", "twk-fps-label", meta.label ?? words()("monitor", "Monitor")), val);

  let timer = 0,
    raf = 0,
    io: IntersectionObserver | undefined;
  const gone = lifeOf(wrap);
  // toFixed throws past 100; a missing value reads as a dash.
  const decimals = Number.isFinite(+meta.decimals) ? Math.min(20, Math.max(0, Math.floor(+meta.decimals))) : 2;
  const fmt = (v: unknown) =>
    v == null
      ? "—"
      : typeof v === "number"
        ? Number.isInteger(v) || !Number.isFinite(v)
          ? String(v)
          : v.toFixed(decimals)
        : typeof v === "object"
          ? json(v)
          : String(v);
  // Also the blade's `destroy`: a panel torn down before it ever connected can never self-stop below.
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = 0;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    io?.disconnect();
  };
  // Not yet in the page idles the tick; once it's gone (lifeOf: a mount then a remove, even before the first tick, or
  // destroy()) it stops. The next frame is booked before the read, so a stop() inside the tick cancels it.
  const poll = (fn: (v: unknown) => void) => {
    const tick = (now?: number) => {
      if (perFrame) raf = requestAnimationFrame(tick);
      if (gone()) return stop();
      if (!wrap.isConnected) return;
      let v: unknown;
      try {
        v = get(now);
      } catch {
        return;
      }
      fn(v);
    };
    if (perFrame) raf = requestAnimationFrame(tick);
    else timer = setInterval(tick, interval);
  };

  if (!graph && meta.rows) {
    val.remove();
    wrap.classList.add("twk-monitor-log");
    // A negative or NaN rows spun the trim loop forever.
    const rows = Math.max(1, Math.floor(+meta.rows) || 1);
    const buf = el("pre", "twk-monitor-buffer");
    buf.style.setProperty("--twk-monitor-rows", rows);
    wrap.append(buf);
    const lines: string[] = [];
    poll((v) => {
      lines.push(fmt(v));
      while (lines.length > rows) lines.shift();
      buf.textContent = lines.join("\n");
    });
    return blade(wrap, stop);
  }
  const readout = (v: unknown) => {
    val.textContent = fmt(v);
  };
  if (!graph) {
    poll(readout);
    return blade(wrap, stop);
  }

  // The last N samples trace behind the label and the reading, across the whole row: an SVG stretched to it, so there's
  // no size or pixel ratio to track. The line keeps to the middle 92% of the height, the area under it runs to the
  // bottom edge, and a gap in the samples lifts the pen.
  const N = 60,
    samples: number[] = new Array(N).fill(NaN),
    svg = svgPart("svg", "twk-monitor-graph"),
    area = svgPart("path", "twk-monitor-area"),
    line = svgPart("path", "twk-monitor-line");
  svg.setAttribute("viewBox", `0 0 ${N - 1} 100`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.append(area, line);
  wrap.prepend(svg);
  let idx = 0;
  const draw = () => {
    let lo = meta.min,
      hi = meta.max;
    if (lo == null || hi == null) {
      let mn = Infinity,
        mx = -Infinity;
      // an Infinity sample would blank the auto-range
      for (const s of samples)
        if (Number.isFinite(s)) {
          if (s < mn) mn = s;
          if (s > mx) mx = s;
        }
      if (mn === Infinity) {
        mn = 0;
        mx = 1;
      } else if (mn === mx) {
        mn -= 0.5;
        mx += 0.5;
      }
      const pad = (mx - mn) * 0.1;
      if (lo == null) lo = mn - pad;
      if (hi == null) hi = mx + pad;
    }
    const span = hi - lo || 1;
    // NaN means no sample yet: the pen lifts rather than drawing a false zero.
    let d = "",
      fill = "",
      pen = false;
    for (let k = 0; k <= N; k++) {
      const s = k < N ? samples[(idx + k) % N] : NaN;
      if (Number.isNaN(s)) {
        if (pen) fill += `L${k - 1} 100Z`;
        pen = false;
        continue;
      }
      const pt = `${k} ${+(96 - clamp((s - lo) / span, 0, 1) * 92).toFixed(2)}`;
      d += (pen ? "L" : "M") + pt;
      fill += (pen ? "L" : `M${k} 100L`) + pt;
      pen = true;
    }
    line.setAttribute("d", d);
    area.setAttribute("d", fill);
  };
  // Drawn only while it can be seen: folded away, on a hidden tab page or scrolled off, it keeps sampling and paints
  // nothing. A fold is
  // read off the DOM: it hides rows with a zero-height clip on one axis and opacity, and an IntersectionObserver sees
  // neither.
  let seen = true;
  if (typeof IntersectionObserver === "function")
    (io = new IntersectionObserver((es) => (seen = es[es.length - 1].intersectionRatio > 0))).observe(wrap);
  // a non-finite sample shows in the readout, not the graph
  poll((v) => {
    const n = typeof v === "number" && Number.isFinite(v);
    if (n) {
      samples[idx] = v;
      idx = (idx + 1) % N;
    }
    if (!seen || wrap.closest(".is-collapsed")) return;
    if (n) draw();
    readout(v);
  });
  return blade(wrap, stop);
}

// ── FPS graph — each frame's timestamp becomes the rate since the last (none on the first or for the probe), 0–120. ──
const frameRate = () => {
  let last = 0;
  return (now?: number) => {
    if (!(now! > 0)) return undefined;
    const fps = last ? 1000 / (now! - last) : undefined;
    last = now!;
    return fps;
  };
};
// ??: an explicit "" label renders none
const createFps = (meta: Meta) =>
  createMonitor(
    {
      ...meta,
      label: meta.label ?? words()("fps", "FPS"),
      get: frameRate(),
      view: "graph",
      min: 0,
      max: 120,
      decimals: 0,
    },
    true,
  );

registerControl("fpsgraph", createFps);
registerControl("monitor", (meta: Meta) => createMonitor(meta)); // the registry passes (meta, onChange), not perFrame
