/* Motion & curves: the motion control, its spring and bézier pieces, the progress playhead, and the plot. */

export const meta = {
  slug: "motion",
  title: "Motion & curves",
  description: "The motion, spring, bézier, progress and plot controls, each driving live motion.",
};

export const intro = `
<p>These controls feed your own animation code. All of them load on first use on the
code-split build.</p>`;

export const examples = [
  {
    id: "motion",
    title: "Motion",
    prose: `<p><code>{ type: "motion" }</code> holds a transition’s timing as an easing curve
      with a duration, or as a spring set by duration and bounce. Either way the param has
      <code>duration</code> in ms and an <code>easing</code> string
      (<code>cubic-bezier(…)</code>, or a sampled <code>linear(…)</code> for a spring), so
      one <code>transition</code> covers both.</p>
      <p>Type into a readout for a spring longer than the slider or a negative bounce. The
      value keeps <code>visualDuration</code> in seconds and <code>bounce</code> from −1 to 1.
      A stiffness, damping and mass config maps to the nearest pair. Tap the stage to send
      the box.</p>`,
    target: `<div class="mo-stage"><div class="mo-box"></div></div>`,
    css: `
      .mo-stage { position: relative; width: 100%; height: 120px; border-radius: 16px; overflow: hidden; cursor: crosshair;
                  background: var(--demo-fill-soft); border: 1px solid var(--demo-line); touch-action: none; }
      .mo-box { position: absolute; top: 50%; left: 0; width: 40px; height: 40px; margin-top: -20px; border-radius: 11px;
                background: #7C5CFF; box-shadow: 0 6px 18px rgba(124, 92, 255, 0.35); transform: translateX(24px); }`,
    run: ({ tweaks, mount, target }) => {
      const stage = target.querySelector(".mo-stage"), box = target.querySelector(".mo-box");
      const panel = tweaks("Motion", {
        move: { type: "motion", visualDuration: 0.45, bounce: 0.3 },   // or { type: "motion", curve: "ease-out", duration: 240 }
      });
      mount.append(panel.el);

      const apply = (p) => { box.style.transition = `transform ${p.move.duration}ms ${p.move.easing}`; };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
      stage.addEventListener("pointerdown", (e) => {
        const r = stage.getBoundingClientRect();
        const x = Math.max(0, Math.min(r.width - 40, e.clientX - r.left - 20)); // the box's left edge, kept inside the stage
        box.style.transform = `translateX(${x}px)`;
      });
    },
  },
  {
    id: "pieces",
    title: "Spring and bézier on their own",
    prose: `<p>Outside a transition, use Motion’s editors alone. <code>{ type: "spring" }</code>
      tunes by physics (stiffness, damping, mass) or by time (duration, bounce). It always
      gives <code>{ stiffness, damping, mass }</code> (plus the time pair in time mode) for a
      simulation to read each frame, as the ball does. <code>{ type: "cubicbezier" }</code>
      is the four-number curve, for any timing function (the dot’s keyframes). Drag its
      handles, or type four numbers, a keyword such as <code>ease-out</code>, or a
      <code>cubic-bezier(…)</code> into the <strong>Ease</strong> row.</p>`,
    target: `
      <div class="pc-stage">
        <div class="pc-track"><div class="pc-ball"></div></div>
        <div class="pc-track"><div class="pc-dot"></div></div>
      </div>`,
    css: `
      .pc-stage { display: flex; flex-direction: column; gap: 14px; width: 100%; }
      .pc-track { position: relative; width: 100%; height: 56px; border-radius: 14px;
                  background: var(--demo-fill-soft); border: 1px solid var(--demo-line); }
      .pc-ball { position: absolute; top: 50%; left: 8px; width: 30px; height: 30px; margin-top: -15px;
                 border-radius: 50%; background: #7C5CFF; box-shadow: 0 0 26px rgba(124, 92, 255, 0.55); }
      .pc-dot { position: absolute; top: 50%; width: 26px; height: 26px; margin-top: -13px; border-radius: 50%;
                background: #ff8a5b; animation: pc-pingpong 1.2s cubic-bezier(0.25, 0.1, 0.25, 1) infinite alternate; }
      @keyframes pc-pingpong { from { left: 8px; } to { left: calc(100% - 34px); } }`,
    run: ({ tweaks, mount, target }) => {
      const ball = target.querySelector(".pc-ball"), dot = target.querySelector(".pc-dot");
      let x = 0, vel = 0, dest = 0, raf = 0;
      const panel = tweaks("Pieces", {
        spring: { type: "spring", stiffness: 220, damping: 18, mass: 1 },
        send: { type: "button", label: "Send the ball", action: () => { dest = dest ? 0 : 1; go(); } },
        curve: { type: "cubicbezier", value: [0.25, 0.1, 0.25, 1] },
        seconds: { type: "slider", value: 1.2, min: 0.2, max: 3, step: 0.1, unit: "s" },
      });
      mount.append(panel.el);

      const go = () => {
        cancelAnimationFrame(raf);
        const tick = () => {
          const { stiffness, damping, mass } = panel.params.spring;
          vel += ((-stiffness * (x - dest) - damping * vel) / mass) / 60;
          x += vel / 60;
          ball.style.left = `calc(8px + ${x} * (100% - 46px))`;
          if (Math.abs(vel) + Math.abs(x - dest) > 0.0005) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      };
      const apply = (p) => {
        dot.style.animationTimingFunction = `cubic-bezier(${p.curve.join(", ")})`;
        dot.style.animationDuration = `${p.seconds}s`;
      };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
    },
  },
  {
    id: "progress",
    title: "Progress",
    prose: `<p><code>{ type: "progress" }</code> is a playhead from 0 to 1. Scrub it, or press
      play to run it to 1 over <code>duration</code> ms (1000 by default);
      <code>loop: true</code> wraps. A press on the track, a key or a typed value pauses it,
      and <code>panel.set()</code> moves it. Here it drives a paused CSS animation, so you
      can hold any frame of the card’s entrance.</p>`,
    target: `<div class="pg-stage"><div class="pg-card"></div></div>`,
    css: `
      .pg-stage { display: flex; align-items: center; justify-content: center; width: 100%; height: 120px; border-radius: 16px;
                  overflow: hidden; background: var(--demo-fill-soft); border: 1px solid var(--demo-line); }
      .pg-card { width: 132px; height: 72px; border-radius: 14px; background: #7C5CFF; box-shadow: 0 10px 26px rgba(124, 92, 255, 0.35);
                 animation: pg-enter 1s linear both paused; animation-delay: calc(var(--pg-at, 0) * -1s); }
      @keyframes pg-enter {
        from { transform: translateY(34px) scale(0.86) rotate(-6deg); opacity: 0; }
        55% { transform: translateY(-8px) scale(1.04) rotate(1deg); opacity: 1; }
        to { transform: none; opacity: 1; }
      }`,
    run: ({ tweaks, mount, target }) => {
      const card = target.querySelector(".pg-card");
      const panel = tweaks("Progress", {
        enter: { type: "progress", duration: 1200 },   // add loop: true and a play wraps round
      });
      mount.append(panel.el);

      // A paused animation shows the frame its negative delay points at.
      const apply = (p) => { card.style.setProperty("--pg-at", p.enter); };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
    },
  },
  {
    id: "plot",
    title: "Plot",
    prose: `<p>An expression grapher over <code>x</code>, with the usual math functions and
      shorthand such as <code>2x</code> and <code>sin x</code>, parsed without
      <code>eval</code>. The param is the expression string. <code>fn</code> graphs a
      function of yours instead (read-only), <code>editable: false</code> hides the field,
      <code>xMin</code>, <code>xMax</code>, <code>yMin</code> and <code>yMax</code> frame it,
      and <code>samples</code> sets the resolution.</p>`,
    target: `<code class="plt-readout">params.wave = "sin(x) * exp(-x / 6)"</code>`,
    css: `
      .plt-readout { font-size: 12.5px; color: var(--demo-muted); background: var(--demo-fill);
                     border: 1px solid var(--demo-line); border-radius: 8px; padding: 8px 14px;
                     max-width: 100%; overflow-wrap: anywhere; }`,
    run: ({ tweaks, mount, target }) => {
      const readout = target.querySelector(".plt-readout");
      const panel = tweaks("Plot", {
        wave: { type: "plot", expr: "sin(x) * exp(-x / 6)", xMin: 0, xMax: 12 },
      });
      mount.append(panel.el);

      const apply = (p) => {
        readout.textContent = `params.wave = ${JSON.stringify(p.wave)}`;
      };
      panel.on(apply);
      panel.ready.then(() => apply(panel.params));
    },
  },
];
