/* Docs shell runtime: copy buttons, code folds, heading permalinks, the mobile nav drawer.
 * The copy/check icons are the kit's own; test/site.test.mjs holds them to icons.ts. */
(() => {
  const ICON_COPY =
    '<svg class="ex-copy-copy" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><mask id="twk-cm"><g stroke="#fff"><path class="ex-copy-back" d="M10 5.25V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h1.25"/><path class="ex-copy-front" d="M8 6h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/></g></mask><rect width="16" height="16" fill="currentColor" stroke="none" mask="url(#twk-cm)"/></svg>';
  const ICON_CHECK =
    '<svg class="ex-copy-check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.33 9.25 6.13 12l6.54-7.33"/></svg>';

  document.querySelectorAll(".ex-codewrap").forEach((wrap) => {
    const code = wrap.querySelector("code");
    if (!code) return;
    const btn = document.createElement("button");
    btn.className = "ex-copy";
    btn.type = "button";
    btn.setAttribute("aria-label", "Copy code");
    btn.innerHTML = `<span class="ex-copy-icons">${ICON_COPY}${ICON_CHECK}</span>`;
    let timer;
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code.textContent);
        btn.classList.add("is-copied");
        btn.setAttribute("aria-label", "Copied");
      } catch {
        btn.setAttribute("aria-label", "Copy failed");
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        btn.classList.remove("is-copied");
        btn.setAttribute("aria-label", "Copy code");
      }, 1400);
    });
    wrap.append(btn);
  });

  // Code tabs: one block shown at a time; Left and Right arrows move between tabs.
  document.querySelectorAll(".ex-tablist").forEach((list) => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const show = (tab) =>
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        const panel = document.getElementById(t.getAttribute("aria-controls"));
        if (panel) panel.hidden = !on;
      });
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => show(tab));
      tab.addEventListener("keydown", (e) => {
        const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!d || e.altKey || e.ctrlKey || e.metaKey) return; // Alt+Left is the browser's Back
        e.preventDefault();
        const next = tabs[(i + d + tabs.length) % tabs.length];
        show(next);
        next.focus();
      });
    });
  });

  // Closed is hidden="until-found", so find-in-page can open a fold; beforematch keeps the toggle in step.
  document.querySelectorAll(".ex-fold-toggle").forEach((btn) => {
    const body = document.getElementById(btn.getAttribute("aria-controls"));
    if (!body) return;
    const set = (open) => {
      btn.setAttribute("aria-expanded", String(open));
      if (open) body.removeAttribute("hidden");
      else body.setAttribute("hidden", "until-found");
    };
    // the page never scrolls on its own
    btn.addEventListener("click", () => set(btn.getAttribute("aria-expanded") !== "true"));
    body.addEventListener("beforematch", () => set(true));
  });

  // Hover-revealed permalinks on anchored section headings.
  document.querySelectorAll(".ex[id] > h2").forEach((h) => {
    const a = document.createElement("a");
    a.className = "h-anchor";
    a.href = "#" + h.parentElement.id;
    a.setAttribute("aria-label", "Link to this section");
    a.textContent = "#";
    h.append(a);
  });

  const menu = document.querySelector(".topbar-menu");
  const setOpen = (open) => {
    document.body.classList.toggle("nav-open", open);
    menu && menu.setAttribute("aria-expanded", String(open));
  };
  menu &&
    menu.addEventListener("click", () => {
      setOpen(!document.body.classList.contains("nav-open"));
    });
  // The scrim is pointer-events:none, so swallow the dismissal click at capture before what's under it activates.
  document.addEventListener(
    "click",
    (e) => {
      if (!document.body.classList.contains("nav-open")) return;
      if (e.target.closest(".sb") || e.target.closest(".topbar-menu")) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.body.classList.contains("nav-open")) setOpen(false);
  });
})();
