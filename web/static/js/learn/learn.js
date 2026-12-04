/* The learn page: hash routes, the dashboard and the module view.
   Needs LearnEngine, LearnProgress, LESSONS and LearnView. */
(function (root) {
  "use strict";

  if (typeof document === "undefined") return;

  const E = root.LearnEngine;
  const P = root.LearnProgress;
  const V = root.LearnView;
  const app = document.getElementById("app");
  const announcer = document.getElementById("announce");

  const STEP_MS = 2200;
  const SPEEDS = [0.5, 1, 2, 4, 8, 16];
  const EXPLORE_TOGGLES = 3;
  const MAX_COUNT_NODES = 64;
  const MAX_MATRIX_NODES = 12;

  let LIST = [];
  let scope = null;
  let speed = 1;
  let predictMode = false;

  /* ---------- small helpers ---------- */

  /* Timers and global listeners that die together when a view is left. */
  function makeScope() {
    const cleanups = [];
    let dead = false;
    return {
      add(fn) { if (dead) fn(); else cleanups.push(fn); },
      on(target, type, fn) {
        target.addEventListener(type, fn);
        this.add(() => target.removeEventListener(type, fn));
      },
      dispose() {
        dead = true;
        cleanups.splice(0).forEach((fn) => fn());
      },
    };
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  function plural(n, one, many) { return `${n} ${n === 1 ? one : many || one + "s"}`; }

  function letter(i) {
    return i < 26 ? String.fromCharCode(65 + i) : "C" + (i + 1);
  }

  /* "c1", "c2": never confused with vertices named A, B, C */
  function componentTag(i) { return "c" + (i + 1); }

  function shorten(text, max) {
    const flat = String(text || "").replace(/\s+/g, " ").trim();
    return flat.length > max ? flat.slice(0, max - 3).trimEnd() + "..." : flat;
  }

  function message(err) {
    return err && err.message ? err.message : String(err);
  }

  function announce(text) {
    if (announcer) announcer.textContent = text;
  }

  function reducedMotion() {
    return Boolean(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function entryFor(state, id) {
    return Object.prototype.hasOwnProperty.call(state.lessons, id)
      ? state.lessons[id]
      : { visited: false, lab: false, best: 0, total: 0, seen: [] };
  }

  function statusOf(entry) {
    if (P.isDone(entry)) return { key: "done", label: "Done", mark: "[x]" };
    if (entry.visited || entry.lab || entry.total) return { key: "progress", label: "In progress", mark: "[~]" };
    return { key: "new", label: "Not started", mark: "[ ]" };
  }

  function button(label, kind, onClick, extra) {
    return V.h("button", Object.assign({ type: "button", class: "btn btn--" + kind, onclick: onClick }, extra), label);
  }

  function link(label, kind, href, extra) {
    return V.h("a", Object.assign({ class: "btn btn--" + kind, href }, extra), label);
  }

  function framed(tag, className, ...kids) {
    return V.h(tag, { class: "bracket-frame " + className }, V.corners(), ...kids);
  }

  function storageNotice() {
    if (P.isPersistent()) return null;
    return V.h("p", { class: "notice", role: "status" },
      "This browser is not allowing progress to be saved. Everything still works, but progress will be lost when you close or reload the page.");
  }

  /* Like Element.append, but skips the null and false left by conditions
     (the native method would print them as words). */
  function put(parent, ...kids) {
    parent.append(...kids.filter((kid) => kid !== null && kid !== undefined && kid !== false));
  }

  function errorBox(title, detail, actions) {
    return V.h("div", { class: "error-box", role: "alert" },
      V.h("h2", { text: title }),
      V.h("p", { class: "mono error-box__detail", text: detail }),
      V.h("div", { class: "button-row" }, actions));
  }

  /* ---------- dashboard ---------- */

  /* The newest few notes, with the older ones folded away. */
  function noteList(notes) {
    const newest = notes.slice().reverse();
    const list = (items) => V.h("ul", { class: "ticks" }, items.map((item) => V.h("li", { text: item })));
    if (newest.length <= 3) return list(newest);
    return [list(newest.slice(0, 3)),
      V.h("details", { class: "more" },
        V.h("summary", { text: plural(newest.length - 3, "older note") }),
        list(newest.slice(3)))];
  }

  function renderDashboard(view, notice) {
    document.title = "My learning | Maze Solver";
    const state = P.load();
    const ids = LIST.map((l) => l.id);
    const summary = P.summary(ids);
    const started = ids.some((id) => statusOf(entryFor(state, id)).key !== "new");

    const heading = V.h("h1", { class: "page-title", tabindex: "-1", text: "My learning" });
    view.append(
      V.h("header", { class: "dash-head" },
        heading,
        V.h("blockquote", { class: "bar-quote" },
          V.h("p", { text: "Graph theory and spanning trees, taught through the maze. Each module has a lab you can touch, a short explanation and a quiz." }))));
    if (notice) view.append(V.h("p", { class: "notice", role: "status", text: notice }));
    const warning = storageNotice();
    if (warning) view.append(warning);

    /* overall progress and where to go next */
    const lastIndex = ids.indexOf(state.last);
    let target = null;
    let eyebrow = "All modules done";
    if (lastIndex >= 0 && !P.isDone(entryFor(state, state.last))) {
      target = LIST[lastIndex];
      eyebrow = "Continue where you left off";
    } else if (summary.next) {
      target = LIST[ids.indexOf(summary.next)];
      eyebrow = started ? "Up next" : "Start here";
    }
    const bar = V.h("div", {
      class: "meter", role: "progressbar", "aria-label": "Modules done",
      "aria-valuemin": "0", "aria-valuemax": String(summary.total), "aria-valuenow": String(summary.done),
      "aria-valuetext": `${summary.done} of ${summary.total} modules done`,
    });
    LIST.forEach((lesson) => {
      const status = statusOf(entryFor(state, lesson.id));
      bar.append(V.h("span", { class: "meter__cell is-" + status.key }));
    });
    view.append(V.h("div", { class: "dash-top" },
      V.h("section", { class: "card overall", "aria-labelledby": "overall-title" },
        V.h("h2", { id: "overall-title", class: "label", text: "Overall progress" }),
        V.h("p", { class: "overall__value mono" }, `${summary.percent}%`,
          V.h("small", { text: `${summary.done} of ${summary.total} modules done` })),
        bar,
        V.h("p", { class: "muted small", text: "A module is done when you finish its lab and score at least 70% on its quiz." })),
      framed("section", "card continue",
        V.h("h2", { class: "label", text: eyebrow }),
        target
          ? [V.h("p", { class: "continue__title", text: `${pad(target.number)}  ${target.title}` }),
            V.h("p", { class: "muted", text: target.short }),
            link(eyebrow === "Start here" ? "Start module" : "Open module", "solid", "#/module/" + target.id)]
          : [V.h("p", { class: "continue__title", text: "Every module is complete" }),
            V.h("p", { class: "muted", text: "Revisit any lab with a new random graph to keep the ideas fresh." }),
            link("Play a maze", "solid", "index.html#play")])));

    /* module cards */
    view.append(V.h("section", { "aria-labelledby": "modules-title" },
      V.h("h2", { id: "modules-title", class: "block-title", text: "Modules" }),
      V.h("ol", { class: "modules" }, LIST.map((lesson) => {
        const entry = entryFor(state, lesson.id);
        const status = statusOf(entry);
        return V.h("li", null, V.h("a", { class: "module-card is-" + status.key, href: "#/module/" + lesson.id },
          V.h("span", { class: "module-card__top mono" },
            V.h("span", { class: "module-card__num", text: pad(lesson.number) }),
            V.h("span", { text: `${lesson.level} / ${lesson.minutes} min` })),
          V.h("span", { class: "module-card__title", text: lesson.title }),
          V.h("span", { class: "module-card__short", text: lesson.short }),
          V.h("span", { class: "module-card__foot" },
            V.h("span", { class: "status" }, V.h("span", { class: "mono", "aria-hidden": "true", text: status.mark }), " " + status.label),
            V.h("span", { class: "mono muted", text: `Lab ${entry.lab ? "done" : "open"} / Quiz ${entry.total ? `${entry.best}/${entry.total}` : "not taken"}` }))));
      }))));

    /* what has been learned and seen */
    const finished = LIST.filter((l) => P.isDone(entryFor(state, l.id)));
    const noted = LIST.filter((l) => entryFor(state, l.id).seen.length);
    view.append(V.h("div", { class: "dash-columns" },
      V.h("section", { class: "card", "aria-labelledby": "learned-title" },
        V.h("h2", { id: "learned-title", class: "block-title", text: "What I have learned" }),
        finished.length
          ? finished.map((l) => V.h("div", { class: "log" },
            V.h("h3", null, V.h("a", { href: "#/module/" + l.id, text: `${pad(l.number)} ${l.title}` })),
            V.h("ul", { class: "ticks" }, (l.learn || []).map((item) => V.h("li", { text: item })))))
          : V.h("p", { class: "muted", text: "Nothing here yet. Finish a module and its key ideas are collected in this list." })),
      V.h("section", { class: "card", "aria-labelledby": "seen-title" },
        V.h("h2", { id: "seen-title", class: "block-title", text: "What I have seen" }),
        noted.length
          ? noted.map((l) => V.h("div", { class: "log" },
            V.h("h3", null, V.h("a", { href: "#/module/" + l.id, text: `${pad(l.number)} ${l.title}` })),
            noteList(entryFor(state, l.id).seen)))
          : V.h("p", { class: "muted", text: "Nothing here yet. Results from your labs are written down here as you go." }))));

    /* reset, with an in-page confirmation */
    const zone = V.h("div", { class: "reset" });
    function showReset(focus) {
      V.clear(zone);
      const open = button("Reset progress", "ghost", askReset, { disabled: !started });
      zone.append(open);
      if (!started) zone.append(V.h("p", { class: "muted small", text: "There is no progress to reset yet." }));
      if (focus) open.focus();
    }
    function askReset() {
      V.clear(zone);
      const keep = button("Keep my progress", "solid", () => showReset(true));
      zone.append(
        V.h("p", { id: "reset-question", text: "Delete all progress, quiz scores and notes? This cannot be undone." }),
        V.h("div", { class: "button-row", role: "group", "aria-labelledby": "reset-question" },
          keep,
          button("Yes, delete it", "ghost", () => {
            P.reset();
            show("Progress has been reset.");
          })));
      keep.focus();
    }
    showReset(false);
    view.append(zone);
    return heading;
  }

  /* ---------- module view ---------- */

  function renderModule(view, lesson, viewScope) {
    document.title = `${lesson.title} | Learn | Maze Solver`;
    P.visit(lesson.id);
    const index = LIST.indexOf(lesson);
    const previous = LIST[index - 1];
    const next = LIST[index + 1];

    const status = V.h("p", { class: "module-status mono", role: "status" });
    const watchers = [];   // other parts of the page that depend on progress
    function refreshStatus() {
      watchers.forEach((fn) => fn());
      const entry = entryFor(P.load(), lesson.id);
      const s = statusOf(entry);
      const text = `${s.mark} ${s.label}  /  Lab ${entry.lab ? "done" : "not finished"}  /  Quiz ${entry.total ? `best ${entry.best}/${entry.total}` : "not taken"}`;
      if (status.textContent !== text) status.textContent = text;
      status.className = "module-status mono is-" + s.key;
    }

    const heading = V.h("h1", { class: "page-title page-title--module", tabindex: "-1", text: lesson.title });
    function jumpTo(id) {
      const section = document.getElementById(id);
      if (!section) return;
      section.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
      const title = section.querySelector("h2");
      if (title) title.focus({ preventScroll: true });
    }

    view.append(V.h("header", { class: "module-head" },
      V.h("nav", { class: "crumbs mono", "aria-label": "Module navigation" },
        V.h("a", { href: "#/", text: "< All modules" }),
        V.h("span", { class: "crumbs__side" },
          previous ? V.h("a", { href: "#/module/" + previous.id, "aria-label": "Previous module: " + previous.title, text: "Previous" }) : null,
          next ? V.h("a", { href: "#/module/" + next.id, "aria-label": "Next module: " + next.title, text: "Next" }) : null)),
      V.h("p", { class: "eyebrow mono", text: `Module ${pad(lesson.number)} of ${LIST.length} / ${lesson.level} / about ${lesson.minutes} min` }),
      heading,
      V.h("p", { class: "module-short", text: lesson.short }),
      V.h("div", { class: "module-meta" },
        status,
        V.h("div", { class: "jumps", role: "group", "aria-label": "Jump to" },
          [["lab", "Lab"], ["theory", "Theory"], ["quiz", "Quiz"]].map(([id, label]) =>
            V.h("button", { type: "button", class: "chip", onclick: () => jumpTo(id) }, label))))));
    const warning = storageNotice();
    if (warning) view.append(warning);

    /* the two study panels */
    const whyTitle = V.h("h3", { class: "label", text: "The idea right now" });
    const whyText = V.h("p", { class: "why" });
    const seeText = V.h("p", { class: "step-text", "aria-live": "polite", "aria-atomic": "true" });
    const seePanels = V.h("div", { class: "data-panels" });
    const seeLegend = V.h("div");
    const side = {
      why(text, title) {
        whyTitle.textContent = title || "The idea right now";
        whyText.textContent = text || "";
      },
      text(text) {
        if (seeText.textContent !== text) seeText.textContent = text || "";
      },
      panels(panels) {
        V.clear(seePanels);
        (Array.isArray(panels) ? panels : []).forEach((panel) => {
          const items = Array.isArray(panel.items) ? panel.items : [];
          seePanels.append(V.h("div", { class: "data-panel" },
            V.h("h3", { class: "label", text: panel.title }),
            items.length
              ? V.h("ul", { class: "tokens mono" }, items.map((item) => V.h("li", { text: item })))
              : V.h("p", { class: "muted small", text: "empty" })));
        });
      },
      legend(items, note) {
        V.clear(seeLegend);
        if (items && items.length) seeLegend.append(V.h("h3", { class: "label", text: "Legend" }), V.legend(items));
        if (note) seeLegend.append(V.h("p", { class: "legend-note", text: note }));
      },
    };

    const learnCard = V.h("section", { class: "card study__learn", "aria-labelledby": "learn-title" },
      V.h("h2", { id: "learn-title", class: "panel-title", text: "What you are learning" }),
      V.h("ul", { class: "ticks" }, (lesson.learn || []).map((item) => V.h("li", { text: item }))),
      V.h("div", { class: "why-box" }, whyTitle, whyText));
    const seeCard = V.h("section", { class: "card study__see", "aria-labelledby": "see-title" },
      V.h("h2", { id: "see-title", class: "panel-title", text: "What you are seeing" }),
      seeText,
      seePanels,
      seeLegend,
      V.h("div", { class: "how-to-read" },
        V.h("h3", { class: "label", text: "How to read this picture" }),
        V.h("p", { text: lesson.see })));
    const labBox = V.h("section", { class: "study__lab", id: "lab", "aria-labelledby": "lab-title" });
    view.append(V.h("div", { class: "study" }, labBox, seeCard, learnCard));

    /* lab */
    mountLab(labBox, lesson, side, viewScope, refreshStatus);

    /* theory */
    view.append(V.h("section", { class: "block", id: "theory", "aria-labelledby": "theory-title" },
      V.h("h2", { id: "theory-title", class: "block-title", tabindex: "-1", text: "Theory" }),
      V.h("div", { class: "theory" }, (lesson.sections || []).map((section) => {
        const body = V.h("div", { class: "theory__body" });
        body.innerHTML = section.body;   // trusted static HTML from lessons.js
        return V.h("article", { class: "card" }, V.h("h3", { text: section.heading }), body);
      })),
      V.h("aside", { class: "maze-note" },
        V.h("div", { class: "bar-quote" },
          V.h("h3", { class: "label", text: "In the maze" }),
          V.h("p", { text: lesson.maze })),
        link("Try it in the game", "ghost", "index.html#play"))));

    view.append(buildQuiz(lesson, refreshStatus, (fn) => watchers.push(fn)));

    view.append(V.h("nav", { class: "pager", "aria-label": "Other modules" },
      previous
        ? V.h("a", { class: "pager__link", href: "#/module/" + previous.id },
          V.h("span", { class: "label", text: "Previous module" }),
          V.h("span", { text: `${pad(previous.number)} ${previous.title}` }))
        : V.h("span"),
      V.h("a", { class: "pager__link pager__link--next", href: next ? "#/module/" + next.id : "#/" },
        V.h("span", { class: "label", text: next ? "Next module" : "Finished" }),
        V.h("span", { text: next ? `${pad(next.number)} ${next.title}` : "Back to My learning" }))));

    refreshStatus();
    return heading;
  }

  /* ---------- lab shell: presets, seeds, errors ---------- */

  function mountLab(box, lesson, side, viewScope, refreshStatus) {
    const lab = lesson.lab || {};
    const presets = Array.isArray(lab.presets) ? lab.presets : [];
    let seed = 1;   // shared by the presets, so two algorithms can be compared on the same graph
    let current = 0;
    let labScope = null;
    viewScope.add(() => { if (labScope) labScope.dispose(); });

    const chips = presets.map((preset, i) => V.h("button", {
      type: "button", class: "chip", "aria-pressed": "false",
      onclick: () => { current = i; load(); },
    }, preset.label));
    const seedNote = V.h("span", { class: "mono muted small" });
    const reseed = button("New random graph", "ghost", () => {
      const old = seed;
      do { seed = 1 + Math.floor(Math.random() * 999999); } while (seed === old);
      load();
      announce(`New random graph, seed ${seed}.`);
    });
    const body = V.h("div", { class: "lab__body" });

    box.append(
      V.h("h2", { id: "lab-title", class: "panel-title", tabindex: "-1", text: "Lab" }),
      V.h("p", { class: "lab__intro", text: lab.intro || "" }),
      V.h("div", { class: "lab__presets" },
        presets.length > 1 ? V.h("div", { class: "toggle-group", role: "group", "aria-label": "Choose an example" }, chips) : null,
        V.h("div", { class: "lab__seed" }, reseed, seedNote)),
      body);

    function fail(err) {
      if (labScope) labScope.dispose();
      V.clear(body);
      side.text("The lab could not be drawn.");
      side.why("The theory and the quiz below still work.");
      side.panels([]);
      side.legend([]);
      body.append(errorBox("This lab hit a problem", message(err), [
        button("Try again", "solid", () => {
          const preset = presets[current];
          if (preset && preset.reseed) seed += 1;
          load();
        }),
        link("All modules", "ghost", "#/"),
      ]));
    }

    function load() {
      if (labScope) labScope.dispose();
      labScope = makeScope();
      V.clear(body);
      try {
        const preset = presets[current];
        if (!preset) throw new Error("This module has no lab example.");
        chips.forEach((chip, i) => {
          chip.classList.toggle("is-active", i === current);
          chip.setAttribute("aria-pressed", String(i === current));
        });
        reseed.hidden = !preset.reseed;
        seedNote.textContent = preset.reseed ? "seed " + seed : "";
        const data = preset.make(seed);
        if (!data || !data.graph || !Array.isArray(data.graph.nodes) || !data.graph.nodes.length || !Array.isArray(data.graph.edges)) {
          throw new Error("The example did not produce a graph.");
        }
        const context = {
          lesson, lab, preset, data, side, scope: labScope, body, fail,
          complete(notes) {
            P.completeLab(lesson.id);
            (notes || []).forEach((text) => P.note(lesson.id, text));
            refreshStatus();
          },
          /* run a UI update; any error becomes a readable lab error */
          safe(fn) {
            return (...args) => {
              try { fn(...args); } catch (err) { console.error(err); fail(err); }
            };
          },
        };
        if (lab.type === "trace") traceLab(context);
        else if (lab.type === "build") buildLab(context);
        else if (lab.type === "explore") exploreLab(context);
        else throw new Error(`Unknown lab type "${lab.type}".`);
      } catch (err) {
        console.error(err);
        fail(err);
      }
    }

    load();
  }

  function stage(graphView) {
    return framed("div", "stage", V.h("div", { class: "stage__scroll" }, graphView.el));
  }

  /* ---------- trace lab ---------- */

  /* What the marks mean differs from one algorithm to the next, so the legend
     says it in that algorithm's own words. */
  function traceWords(lessonId, presetId) {
    const final = { path: "On the final path (bright fill)" };
    if (lessonId === "bfs-dfs") {
      const dfs = presetId.startsWith("dfs");
      return {
        badge: dfs ? "Number beside a cell: the order in which DFS first visited it." : "Number beside a cell: its layer, the distance from the start in moves.",
        node: Object.assign({
          frontier: dfs ? "On the stack (dashed ring)" : "Waiting in the queue (dashed ring)",
          visited: dfs ? "Visited, no longer on the stack (filled)" : "Taken from the queue (filled)",
        }, final),
        edge: { rejected: "Skipped, it leads to a known cell (crossed out)", candidate: "Found a waiting cell (dashed)" },
      };
    }
    if (lessonId === "kruskal") {
      return {
        badge: "Tag beside a vertex (s1, s2, ...): the set, or component, it belongs to now.",
        node: { current: "End of the edge being checked (double ring)", visited: "Touched by an accepted edge (filled)" },
        edge: { rejected: "Rejected, it would close a cycle (crossed out)" },
      };
    }
    if (lessonId === "prim") {
      return {
        badge: "",
        node: { frontier: "Outside the tree, can join next (dashed ring)", current: "Just joined the tree (double ring)", visited: "In the tree (filled)" },
        edge: { candidate: "Leaves the tree (dashed)", current: "Just added (extra thick)", rejected: "Both ends already in the tree (crossed out)" },
      };
    }
    if (lessonId === "dijkstra") {
      const star = presetId.startsWith("astar");
      return {
        badge: star ? "Numbers beside a vertex, g+h: cost from the start so far plus the estimate to the goal. A dash means not reached yet."
          : "Number beside a vertex: its best known distance from the start (∞ means not reached yet).",
        node: Object.assign({ frontier: "Waiting to be settled (dashed ring)", current: "Being settled now (double ring)", visited: "Settled, distance final (filled)" }, final),
        edge: { candidate: "Best known route to a waiting vertex (dashed)", tree: "In the shortest path tree (thick solid)" },
      };
    }
    if (lessonId === "wilson") {
      const carve = presetId.startsWith("carve");
      return {
        badge: carve ? "" : "The tag \"root\" marks the first vertex of the tree.",
        node: carve ? { frontier: "On the stack (dashed ring)", current: "Carver is here (double ring)", visited: "Visited, no longer on the stack (filled)" }
          : { current: "Head of the walk (double ring)", visited: "In the tree (filled)" },
        edge: carve ? { tree: "Carved passage (thick solid)", current: "Just carved (extra thick)" }
          : { rejected: "Loop just erased (crossed out)" },
      };
    }
    if (lessonId === "bipartite") {
      return {
        badge: "Number beside a vertex: its group, 1 or 2.",
        node: { idle: "Not coloured yet (thin ring)", a: "Group 1 (circle)", b: "Group 2 (square)", path: "On the odd cycle (bright fill)" },
        edge: { tree: "Used to pass a colour on (thick solid)", current: "Joins two vertices of one group (extra thick)", path: "On the odd cycle (double line)" },
      };
    }
    return { badge: "", node: {}, edge: {} };
  }

  function traceLegend(graph, steps, open, words) {
    const nodes = new Set(["idle"]);
    const edges = new Set();
    steps.forEach((step) => {
      Object.values(step.nodes || {}).forEach((state) => nodes.add(state));
      Object.values(step.edges || {}).forEach((state) => edges.add(state));
    });
    if (!open || graph.edges.some((e) => open.has(e.id))) edges.add("idle");
    if (open && graph.edges.some((e) => !open.has(e.id))) edges.add("closed");
    return V.NODE_STATES.filter((s) => nodes.has(s)).map((state) => ({ kind: "node", state, label: words.node[state] }))
      .concat(V.EDGE_STATES.filter((s) => edges.has(s)).map((state) => ({ kind: "edge", state, label: words.edge[state] })));
  }

  function resultNote(label, trace, weighted) {
    const result = trace.result || {};
    if (Array.isArray(result.order)) {
      const visited = `visited ${plural(result.order.length, "vertex", "vertices")}`;
      if (Array.isArray(result.path)) return `${label}: ${visited}, found a path of cost ${result.cost}.`;
    }
    if (Array.isArray(result.tree) && typeof result.weight === "number" && !Array.isArray(result.order)) {
      return `${label}: built a tree of ${plural(result.tree.length, "edge")}${weighted ? `, total weight ${result.weight}` : ""}.`;
    }
    return `${label}: ${shorten(trace.steps[trace.steps.length - 1].text.replace(/^Finished[:.]\s*/, ""), 130)}`;
  }

  function traceLab(ctx) {
    const { data, side, scope: labScope, body, preset } = ctx;
    const graph = data.graph;
    const trace = data.trace;
    if (!trace || !Array.isArray(trace.steps) || !trace.steps.length) throw new Error("The example did not produce any steps.");
    const steps = trace.steps;
    const last = steps.length - 1;
    const open = Array.isArray(data.open) ? new Set(data.open) : null;
    const hasPredictions = steps.some((step, i) => i < last && step.predict && step.predict.answers && step.predict.answers.length);

    let at = 0;
    let timer = null;
    let completed = false;
    let scoreNoted = false;
    const firstTry = new Map();   // step index -> was the first guess right
    const solved = new Set();     // steps answered correctly

    const words = traceWords(ctx.lesson.id, preset.id);
    const graphView = V.createGraphView(graph, { engine: E, onPick: ctx.safe(pick), words });
    /* narrow screens put the side panels far below the controls, so repeat the
       sentence under the graph there (hidden from screen readers: it is a copy) */
    const caption = V.h("p", { class: "stage-caption", "aria-hidden": "true" });

    const question = V.h("p", { class: "predict__question" });
    const feedback = V.h("p", { class: "predict__feedback", role: "status" });
    const score = V.h("p", { class: "predict__score mono" });
    const predictBox = V.h("div", { class: "predict" }, question, feedback, score);

    const control = (label, kind, fn) => button(label, kind, ctx.safe(fn));
    const restart = control("Restart", "ghost", () => { pause(); rewind(); });
    const back = control("Back", "ghost", () => { pause(); go(at - 1); });
    const play = control("Play", "solid", () => (timer === null ? start() : pause()));
    const forward = control("Next", "ghost", () => { pause(); go(at + 1); });
    const end = control("Result", "ghost", () => { pause(); go(last); });
    end.setAttribute("aria-label", "Skip to the result");

    const counter = V.h("span", { class: "mono transport__count" });
    const slider = V.h("input", {
      type: "range", min: "0", max: String(last), step: "1", value: "0", "aria-label": "Step",
      oninput: ctx.safe(() => { pause(); go(Number(slider.value)); }),
    });
    const speedSelect = V.h("select", {
      class: "input select",
      onchange: ctx.safe(() => {
        speed = Number(speedSelect.value) || 1;
        if (timer !== null) { clearTimeout(timer); schedule(); }
      }),
    }, SPEEDS.map((s) => V.h("option", { value: s, selected: s === speed }, s + "x")));
    const toggle = V.h("input", {
      type: "checkbox", checked: predictMode && hasPredictions, disabled: !hasPredictions,
      onchange: ctx.safe(() => {
        predictMode = toggle.checked;
        pause();
        feedback.textContent = "";
        render();
      }),
    });

    body.append(
      predictBox,
      stage(graphView),
      caption,
      V.h("div", { class: "transport" },
        V.h("div", { class: "transport__scrub" }, slider, counter),
        V.h("div", { class: "transport__buttons" }, restart, back, play, forward, end),
        V.h("div", { class: "transport__options" },
          V.h("label", { class: "inline-field" }, "Speed", speedSelect),
          V.h("label", { class: "check" }, toggle,
            V.h("span", { text: hasPredictions ? "Predict mode: you pick the next move" : "Predict mode is not available for this example" }))),
        V.h("p", { class: "hint mono", text: "Left and right arrow keys step through the trace." })));

    side.legend(traceLegend(graph, steps, open, words), words.badge);

    function asking() {
      const p = steps[at].predict;
      return predictMode && at < last && !solved.has(at) && p && Array.isArray(p.answers) && p.answers.length ? p : null;
    }

    function describe(kind, id) {
      return kind === "node" ? "vertex " + graphView.name(id) : "edge " + graphView.edgeName(id);
    }

    function render() {
      const step = steps[at];
      const prompt = asking();
      graphView.update({ nodes: step.nodes, edges: step.edges, badges: step.badges, open, pick: prompt ? prompt.kind : null });
      side.text(step.text);
      caption.textContent = step.text;
      side.why(step.why, "The idea behind this step");
      side.panels(step.panels);

      predictBox.hidden = !(predictMode && hasPredictions);
      predictBox.classList.toggle("is-asking", Boolean(prompt));
      if (prompt) question.textContent = `Your turn. ${prompt.question} Pick ${prompt.kind === "node" ? "a vertex" : "an edge"} on the graph.`;
      else if (at === last) question.textContent = "This trace is finished. Restart or choose a new graph to predict again.";
      else question.textContent = "No question at this step. Press Next or Play to reach the next one.";
      const right = Array.from(firstTry.values()).filter(Boolean).length;
      score.textContent = `Score: ${right} of ${firstTry.size} right on the first try`;

      counter.textContent = `Step ${at + 1} of ${steps.length}`;
      slider.value = String(at);
      slider.setAttribute("aria-valuetext", counter.textContent);
      const focused = document.activeElement;
      restart.disabled = at === 0;
      back.disabled = at === 0;
      forward.disabled = at === last;
      end.disabled = at === last;
      forward.textContent = prompt ? "Skip" : "Next";
      play.textContent = timer !== null ? "Pause" : at === last ? "Replay" : "Play";
      play.disabled = last === 0;
      /* never strand keyboard focus on a button that just became disabled */
      if (focused && focused.disabled && body.contains(focused)) (play.disabled ? slider : play).focus();
    }

    function go(target) {
      const clamped = Math.min(last, Math.max(0, Math.trunc(target) || 0));
      if (clamped !== at) feedback.textContent = "";
      at = clamped;
      render();
      if (at !== last) return;
      const notes = completed ? [] : [resultNote(preset.label, trace, graphView.weighted)];
      if (firstTry.size && !scoreNoted) {
        scoreNoted = true;
        const right = Array.from(firstTry.values()).filter(Boolean).length;
        notes.push(`${preset.label}: predicted ${right} of ${firstTry.size} moves on the first try.`);
      }
      if (notes.length) ctx.complete(notes);
      if (!completed) {
        completed = true;
        announce("Lab complete: you reached the end of the trace.");
      }
    }

    /* Back to the first step, with a clean prediction score. */
    function rewind() {
      firstTry.clear();
      solved.clear();
      scoreNoted = false;
      feedback.textContent = "";
      go(0);
      render();
    }

    function schedule() {
      timer = setTimeout(ctx.safe(tick), STEP_MS / speed);
    }

    function tick() {
      timer = null;
      go(at + 1);
      if (at < last && !asking()) schedule();
      render();
    }

    function start() {
      if (at === last) rewind();
      if (asking()) {
        feedback.textContent = "Play waits here until you answer. Pick on the graph, or press Skip.";
        return;
      }
      if (last === 0) return;
      schedule();
      render();
    }

    function pause() {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      render();
    }

    function pick(kind, id) {
      const prompt = asking();
      if (!prompt || prompt.kind !== kind) return;
      const right = prompt.answers.includes(id);
      if (!firstTry.has(at)) firstTry.set(at, right);
      if (!right) {
        render();
        feedback.textContent = `Not ${describe(kind, id)}. Check the lists under "What you are seeing" and try again, or press Skip.`;
        return;
      }
      solved.add(at);
      const hadFocus = graphView.el.contains(document.activeElement);
      go(at + 1);
      const after = (kind === "node" ? steps[at].nodes : steps[at].edges) || {};
      const taken = prompt.answers.find((answer) => after[answer] === "current");
      feedback.textContent = after[id] === "current" || taken === undefined
        ? `Correct: ${describe(kind, id)}.`
        : `Correct: ${describe(kind, id)} is a valid choice. More than one answer was right here, and this run takes ${describe(kind, taken)}.`;
      if (hadFocus && !asking()) (forward.disabled ? play : forward).focus({ preventScroll: true });
    }

    labScope.add(() => { if (timer !== null) clearTimeout(timer); timer = null; });
    labScope.on(document, "keydown", ctx.safe((event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.target && event.target.closest && event.target.closest("input, select, textarea")) return;
      if (event.key === "ArrowRight") { pause(); go(at + 1); } else if (event.key === "ArrowLeft") { pause(); go(at - 1); }
    }));

    go(0);
  }

  /* ---------- build lab ---------- */

  function buildLab(ctx) {
    const { lab, data, side, body, preset } = ctx;
    const graph = data.graph;
    const minimum = lab.goal === "minimum";
    const connected = new Set(E.components(graph)).size === 1;
    const best = minimum && connected ? E.mstWeight(graph) : null;
    const selected = new Set();
    const history = [];
    let solved = false;

    const graphView = V.createGraphView(graph, { engine: E, onPick: ctx.safe(toggle) });
    const verdict = V.h("p", { class: "verdict", role: "status" });
    const checks = V.h("ul", { class: "checklist" });
    const undo = button("Undo", "ghost", ctx.safe(() => {
      const id = history.pop();
      if (id === undefined) return;
      flip(id);
      render(`You undid your last change to edge ${graphView.edgeName(id)}.`);
    }));
    const clearAll = button("Clear", "ghost", ctx.safe(() => {
      selected.clear();
      history.length = 0;
      render("You cleared every edge.");
    }));

    put(body,
      V.h("p", { class: "goal" }, V.h("strong", { text: "Goal: " }),
        minimum
          ? "select edges that form a minimum spanning tree, the cheapest way to connect every vertex."
          : "select edges that form a spanning tree: every vertex connected, no cycle."),
      connected ? null : V.h("p", { class: "notice", text: "This graph is not connected, so it has no spanning tree. Choose another example." }),
      stage(graphView),
      verdict,
      checks,
      V.h("div", { class: "button-row" }, undo, clearAll),
      V.h("p", { class: "hint mono", text: "Click an edge to add or remove it. Keyboard: Tab to an edge, arrows to move, Enter to toggle." }));

    side.legend([
      { kind: "edge", state: "idle", label: "Available edge (thin line)" },
      { kind: "edge", state: "selected" },
      { kind: "edge", state: "cycle", label: "Selected and part of a cycle (crossed)" },
      { kind: "node", state: "visited", label: "Connected by your finished tree (filled)" },
    ], "Tags beside vertices (c1, c2, ...) mark groups that your edges already join together.");

    function flip(id) {
      if (selected.has(id)) selected.delete(id); else selected.add(id);
    }

    function toggle(kind, id) {
      if (kind !== "edge") return;
      flip(id);
      history.push(id);
      render(`You ${selected.has(id) ? "selected" : "removed"} edge ${graphView.edgeName(id)}.`);
    }

    function check(ok, label, detail) {
      return V.h("li", { class: ok ? "is-yes" : "is-no" },
        V.h("span", { class: "mono checklist__mark", text: ok ? "[x]" : "[ ]" }),
        V.h("span", { text: label }),
        V.h("span", { class: "mono", text: detail }));
    }

    function render(action) {
      const ids = Array.from(selected).sort((a, b) => a - b);
      const tree = E.isSpanningTree(graph, ids);
      const component = E.components(graph, ids);
      const cycle = tree.hasCycle ? E.findCycle(graph, ids) || [] : [];
      const weight = E.totalWeight(graph, ids);
      const success = tree.ok && (!minimum || weight === best);

      const edges = {};
      ids.forEach((id) => { edges[id] = "selected"; });
      cycle.forEach((id) => { edges[id] = "cycle"; });
      const nodes = {};
      const badges = {};
      const size = new Map();
      component.forEach((c) => size.set(c, (size.get(c) || 0) + 1));
      graph.nodes.forEach((n) => {
        if (success) nodes[n.id] = "visited";
        else if (size.get(component[n.id]) > 1 && tree.components > 1) badges[n.id] = componentTag(component[n.id]);
      });
      graphView.update({ nodes, edges, badges, pick: "edge", pressed: selected });

      V.clear(checks).append(
        check(tree.edges === tree.needed, "Exactly |V| - 1 edges", `${tree.edges} of ${tree.needed}`),
        check(!tree.hasCycle, "No cycle", tree.hasCycle ? "cycle found" : "none"),
        check(tree.components === 1, "Connected", plural(tree.components, "component")));
      if (minimum && best !== null) checks.append(check(success, "Smallest total weight", `yours ${weight} / minimum ${best}`));

      let headline;
      let idea;
      if (success) {
        headline = minimum ? `Solved: a minimum spanning tree of total weight ${weight}.` : `Solved: a spanning tree with ${plural(tree.edges, "edge")}.`;
        idea = "A spanning tree connects every vertex with |V| - 1 edges. Remove any one edge and it falls apart; add any other edge and exactly one cycle appears.";
      } else if (tree.hasCycle) {
        headline = `There is a cycle through ${cycle.map((id) => graphView.edgeName(id)).join(", ")}. Remove one of those edges.`;
        idea = "An edge on a cycle is redundant: its two ends stay connected the other way round, so a tree never needs it.";
      } else if (tree.ok) {
        headline = `This is a spanning tree, but it weighs ${weight}. The minimum is ${best}.`;
        idea = "Exchange idea: add a lighter unused edge, which closes one cycle, then remove the heaviest edge on that cycle.";
      } else {
        headline = ids.length ? `No cycle so far. The vertices still fall into ${plural(tree.components, "component")}.` : "No edges selected yet. Click an edge to begin.";
        idea = "Each edge that joins two different components lowers the number of components by one. Starting from |V| components, a tree needs |V| - 1 such edges.";
      }
      verdict.textContent = headline;
      verdict.classList.toggle("is-solved", success);
      side.text((action ? action + " " : "") + headline);
      side.why(idea);
      const names = ids.map((id) => graphView.edgeName(id) + (graphView.weighted ? ` (${graph.edges[id].w})` : ""));
      side.panels([{ title: "Your edges", items: names.length > 14 ? names.slice(0, 14).concat(`+${names.length - 14} more`) : names }]);
      undo.disabled = !history.length;
      clearAll.disabled = !selected.size;

      if (success && !solved) {
        solved = true;
        ctx.complete([minimum
          ? `${preset.label}: found a minimum spanning tree of total weight ${weight}.`
          : `${preset.label}: built a spanning tree with ${tree.edges} edges on ${graph.nodes.length} vertices.`]);
      }
    }

    render("");
  }

  /* ---------- explore lab ---------- */

  function exploreLab(ctx) {
    const { data, side, body, preset } = ctx;
    const graph = data.graph;
    const initial = Array.isArray(data.selected) ? data.selected : graph.edges.map((e) => e.id);
    let selected = new Set(initial);
    const counting = ctx.lesson.id === "counting";
    let mode = ctx.lesson.id === "connectivity" ? "components" : "degrees";
    let toggles = 0;
    let completed = false;

    const graphView = V.createGraphView(graph, { engine: E, onPick: ctx.safe(toggle) });
    const modes = [["degrees", "Degrees"], ["components", "Components"], ["colouring", "Two colouring"], ["cycle", "A cycle"]];
    const modeChips = modes.map(([key, label]) => V.h("button", {
      type: "button", class: "chip",
      onclick: ctx.safe(() => { mode = key; render(""); }),
    }, label));

    const stat = (label, note) => {
      const value = V.h("dd", { class: "mono" });
      const el = V.h("div", { class: "figure" }, V.h("dt", { text: label }), value, V.h("p", { class: "figure__note", text: note }));
      return { el, value };
    };
    const stats = {
      v: stat("Vertices |V|", "fixed"),
      e: stat("Edges |E|", "selected"),
      d: stat("Degree sum", "always 2|E|"),
      k: stat("Components k", "connected when 1"),
      c: stat("Cycle rank", "|E| - |V| + k"),
      t: stat("Tree", "connected, no cycle"),
      b: stat("Bipartite", "no odd cycle"),
      n: stat("Spanning trees", "Matrix-Tree theorem"),
    };
    stats.n.el.classList.add("figure--wide");
    const progress = V.h("p", { class: "goal", role: "status" });
    const matrix = V.h("div", { class: "matrix" });
    const details = graph.nodes.length >= 2 && graph.nodes.length <= MAX_MATRIX_NODES
      ? V.h("details", { class: "matrix-box", open: counting },
        V.h("summary", { text: "Show the Laplacian matrix" }),
        V.h("p", { class: "small muted", text: "Diagonal: vertex degrees. Off the diagonal: -1 where two vertices share a selected edge. Cross out the first row and column; the determinant of what is left is the number of spanning trees." }),
        matrix)
      : null;

    const bulk = (label, edges, text) => button(label, "ghost", ctx.safe(() => {
      selected = new Set(edges());
      render(text);
    }));

    put(body,
      progress,
      stage(graphView),
      V.h("div", { class: "view-modes" },
        V.h("span", { class: "label", text: "Mark on the graph" }),
        V.h("div", { class: "toggle-group", role: "group", "aria-label": "Mark on the graph" }, modeChips)),
      V.h("div", { class: "button-row" },
        bulk("Start again", () => initial, "You restored the starting edges."),
        bulk("All edges", () => graph.edges.map((e) => e.id), "You selected every edge."),
        bulk("No edges", () => [], "You removed every edge.")),
      V.h("dl", { class: "figures" }, Object.values(stats).map((s) => s.el)),
      details,
      V.h("p", { class: "hint mono", text: "Click an edge to add or remove it. Keyboard: Tab to an edge, arrows to move, Enter to toggle." }));

    function toggle(kind, id) {
      if (kind !== "edge") return;
      if (selected.has(id)) selected.delete(id); else selected.add(id);
      toggles += 1;
      render(`You ${selected.has(id) ? "added" : "removed"} edge ${graphView.edgeName(id)}.`);
    }

    function drawMatrix(ids) {
      if (!details) return;
      const L = E.laplacian(graph, ids);
      const head = V.h("tr", null, V.h("td"), graph.nodes.map((n) => V.h("th", { scope: "col", text: graphView.name(n.id) })));
      const rows = L.map((row, r) => V.h("tr", null,
        V.h("th", { scope: "row", text: graphView.name(r) }),
        row.map((value, c) => V.h("td", { class: r === 0 || c === 0 ? "is-struck" : null, text: value }))));
      V.clear(matrix).append(V.h("table", { class: "mono" }, V.h("thead", null, head), V.h("tbody", null, rows)));
    }

    function render(action) {
      const ids = Array.from(selected).sort((a, b) => a - b);
      const n = graph.nodes.length;
      const m = ids.length;
      const degree = E.degrees(graph, ids);
      const component = E.components(graph, ids);
      const k = new Set(component).size;
      const cycles = m - n + k;
      const tree = k === 1 && cycles === 0;
      const two = E.isBipartite(graph, ids);
      const sum = degree.reduce((a, b) => a + b, 0);
      const count = n <= MAX_COUNT_NODES ? E.countSpanningTrees(graph, ids).toString() : null;

      const nodes = {};
      const edges = {};
      const badges = {};
      graph.edges.forEach((e) => { edges[e.id] = selected.has(e.id) ? "selected" : "off"; });
      let view = "";
      let idea = "";
      if (mode === "degrees") {
        degree.forEach((d, i) => { badges[i] = String(d); });
        view = "The mark beside each vertex is its degree.";
        idea = counting
          ? "Matrix-Tree theorem: put these degrees on the diagonal of a matrix and -1 for every edge, delete one row and its column, and the determinant counts the spanning trees."
          : "Handshake lemma: every edge adds one to the degree of both of its ends, so the degrees sum to 2|E|. So the number of odd-degree vertices is even.";
      } else if (mode === "components") {
        component.forEach((c, i) => { badges[i] = componentTag(c); });
        view = `Vertices with the same tag can reach each other. There ${k === 1 ? "is 1 component" : `are ${k} components`}.`;
        idea = "A graph is connected when it has exactly one component. Removing a bridge splits one component into two.";
      } else if (mode === "colouring") {
        if (two.ok) {
          two.colors.forEach((colour, i) => { nodes[i] = colour ? "b" : "a"; badges[i] = colour ? "2" : "1"; });
          view = "Every selected edge joins a colour 1 vertex (circle) to a colour 2 vertex (square).";
        } else {
          (two.oddCycle || []).forEach((id) => { edges[id] = "cycle"; });
          view = `The crossed edges form a cycle of odd length ${(two.oddCycle || []).length}, so two colours are not enough.`;
        }
        idea = "A graph is bipartite exactly when it has no cycle of odd length.";
      } else {
        const found = cycles > 0 ? E.findCycle(graph, ids) : null;
        (found || []).forEach((id) => { edges[id] = "cycle"; });
        view = found ? `The crossed edges form one cycle of length ${found.length}.` : "There is no cycle: the selected edges form a forest.";
        idea = "|E| - |V| + k counts the independent cycles. It is zero exactly when the graph is a forest.";
      }
      graphView.update({ nodes, edges, badges, pick: "edge", pressed: selected });
      modeChips.forEach((chip, i) => {
        const on = modes[i][0] === mode;
        chip.classList.toggle("is-active", on);
        chip.setAttribute("aria-pressed", String(on));
      });

      stats.v.value.textContent = n;
      stats.e.value.textContent = m;
      stats.d.value.textContent = sum;
      stats.k.value.textContent = k;
      stats.c.value.textContent = cycles;
      stats.t.value.textContent = tree ? "Yes" : "No";
      stats.b.value.textContent = two.ok ? "Yes" : "No";
      stats.n.value.textContent = count === null ? "too large" : count;
      drawMatrix(ids);

      const summary = `${plural(m, "edge")} on ${plural(n, "vertex", "vertices")}, ${plural(k, "component")}, ${plural(cycles, "independent cycle")}.`;
      side.text(`${action ? action + " " : ""}Now: ${summary} ${view}`);
      side.why(idea);
      const items = degree.map((d, i) => `${graphView.name(i)}: ${d}`);
      side.panels([{ title: "Degrees", items: items.length > 14 ? items.slice(0, 14).concat(`+${items.length - 14} more`) : items }]);

      const states = [
        { kind: "edge", state: "selected", label: "Edge in the graph (thick solid)" },
        { kind: "edge", state: "off", label: "Removed edge (thin dashes)" },
      ];
      if (mode === "colouring" && two.ok) states.push({ kind: "node", state: "a" }, { kind: "node", state: "b" });
      if (mode === "cycle" || (mode === "colouring" && !two.ok)) states.push({ kind: "edge", state: "cycle" });
      side.legend(states);

      progress.textContent = toggles >= EXPLORE_TOGGLES
        ? "Lab complete. Keep experimenting: watch which numbers change together."
        : `To finish this lab, add or remove edges ${EXPLORE_TOGGLES} times (${toggles} of ${EXPLORE_TOGGLES} so far).`;
      if (toggles >= EXPLORE_TOGGLES && !completed) {
        completed = true;
        ctx.complete([`${preset.label}: saw ${summary}${count === null ? "" : ` Spanning trees: ${shorten(count, 30)}.`}`]);
      }
    }

    render("");
  }

  /* ---------- quiz ---------- */

  function buildQuiz(lesson, refreshStatus, watch) {
    const questions = Array.isArray(lesson.quiz) ? lesson.quiz : [];
    const box = V.h("div", { class: "quiz" });
    const title = V.h("h2", { id: "quiz-title", class: "block-title", tabindex: "-1", text: "Quiz" });

    let refreshAdvice = () => {};
    watch(() => refreshAdvice());

    function build() {
      refreshAdvice = () => {};
      V.clear(box);
      let answered = 0;
      let correct = 0;
      const result = V.h("div", { class: "quiz__result", role: "status" });

      questions.forEach((item, q) => {
        const feedback = V.h("div", { class: "quiz__feedback", role: "status" });
        let done = false;
        const options = item.options.map((text, i) => {
          const tag = V.h("span", { class: "quiz__tag mono" });
          const el = V.h("button", { type: "button", class: "quiz__option" },
            V.h("span", { class: "quiz__letter mono", text: letter(i) }),
            V.h("span", { class: "quiz__text", text }),
            tag);
          el.addEventListener("click", () => choose(i));
          return { el, tag };
        });

        function choose(i) {
          if (done) return;
          done = true;
          answered += 1;
          const right = i === item.answer;
          if (right) correct += 1;
          options.forEach((option, j) => {
            option.el.setAttribute("aria-disabled", "true");
            if (j === item.answer) {
              option.el.classList.add("is-correct");
              option.tag.textContent = j === i ? "Your answer: correct" : "Correct answer";
            } else if (j === i) {
              option.el.classList.add("is-wrong");
              option.tag.textContent = "Your answer: wrong";
            }
          });
          feedback.append(V.h("p", null, V.h("strong", { text: right ? "Correct. " : "Not quite. " }), item.why));
          if (answered === questions.length) finish();
        }

        box.append(V.h("fieldset", { class: "card quiz__question" },
          V.h("legend", null, V.h("span", { class: "mono", text: `${q + 1} / ${questions.length}  ` }), item.q),
          V.h("div", { class: "quiz__options" }, options.map((o) => o.el)),
          feedback));
      });

      function finish() {
        P.recordQuiz(lesson.id, correct, questions.length);
        refreshStatus();
        const passed = correct / questions.length >= P.PASS_RATIO;
        const advice = V.h("p");
        refreshAdvice = () => {
          let text;
          if (P.isDone(entryFor(P.load(), lesson.id))) text = "This module is done.";
          else if (!passed) text = "You need at least 70% to finish the module. Read the explanations, then retry.";
          else text = "Quiz passed. Finish the lab above to complete the module.";
          if (advice.textContent !== text) advice.textContent = text;
        };
        refreshAdvice();
        result.append(
          V.h("p", { class: "quiz__score mono", text: `${correct} / ${questions.length}` }),
          advice,
          button("Retry quiz", "ghost", () => {
            build();
            const first = box.querySelector(".quiz__option");
            if (first) first.focus();
          }));
      }

      if (!questions.length) box.append(V.h("p", { class: "muted", text: "This module has no quiz yet." }));
      box.append(result);
    }

    build();
    return V.h("section", { class: "block", id: "quiz", "aria-labelledby": "quiz-title" }, title, box);
  }

  /* ---------- routing ---------- */

  function parseRoute() {
    const hash = root.location.hash;
    if (hash === "" || hash === "#" || hash === "#/") return { lesson: null, unknown: false };
    const match = /^#\/module\/([a-z0-9-]+)\/?$/.exec(hash);
    const lesson = match ? LIST.find((l) => l.id === match[1]) : null;
    return { lesson: lesson || null, unknown: !lesson };
  }

  function fatal(err) {
    V.clear(app).append(errorBox("This page could not be shown", message(err), [
      button("Reload", "solid", () => root.location.reload()),
      button("My learning", "ghost", () => {
        if (root.location.hash === "#/") show();
        else root.location.hash = "#/";
      }),
      link("Back to the game", "ghost", "index.html"),
    ]));
  }

  function show(notice, moveFocus = true) {
    if (scope) scope.dispose();
    scope = makeScope();
    announce("");
    try {
      const route = parseRoute();
      if (route.unknown) {
        root.history.replaceState(null, "", "#/");
        notice = "That page does not exist, so here is your learning overview.";
      }
      const view = V.h("div", { class: "view" });
      V.clear(app).append(view);
      const heading = route.lesson ? renderModule(view, route.lesson, scope) : renderDashboard(view, notice);
      document.querySelectorAll("[data-nav-learn]").forEach((el) => {
        el.classList.add("is-current");
        if (route.lesson) el.removeAttribute("aria-current"); else el.setAttribute("aria-current", "page");
      });
      if (moveFocus) {
        root.scrollTo(0, 0);
        heading.focus({ preventScroll: true });
      }
    } catch (err) {
      console.error(err);
      fatal(err);
    }
  }

  function boot() {
    const missing = [["engine.js", E], ["progress.js", P], ["lessons.js", root.LESSONS], ["view.js", V]]
      .filter(([, value]) => !value).map(([name]) => name);
    if (missing.length || !Array.isArray(root.LESSONS) || !root.LESSONS.length) {
      const text = missing.length ? "Could not load: " + missing.join(", ") : "No lessons were found.";
      if (V) fatal(new Error(text));
      else app.textContent = text + ". Reload the page to try again.";
      return;
    }
    LIST = root.LESSONS;

    const skip = document.getElementById("skip");
    if (skip) skip.addEventListener("click", (event) => { event.preventDefault(); app.focus(); });
    root.addEventListener("hashchange", () => show());
    /* progress changed in another tab: refresh the overview */
    root.addEventListener("storage", (event) => {
      if ((event.key === P.KEY || event.key === null) && !parseRoute().lesson) show(undefined, false);
    });
    show(undefined, false);
  }

  boot();
})(typeof window !== "undefined" ? window : globalThis);
