/* DOM and SVG building for the learn page. Text is always set with textContent;
   the only HTML ever inserted is the trusted lesson body, and learn.js does that. */
(function (root) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  const NODE_STATES = ["idle", "frontier", "current", "visited", "path", "a", "b", "walk"];
  const EDGE_STATES = ["idle", "closed", "candidate", "current", "tree", "rejected", "path", "walk", "selected", "off", "cycle"];

  const NODE_WORDS = {
    idle: "Not reached yet (thin ring)",
    frontier: "Waiting its turn (dashed ring)",
    current: "Being processed now (double ring)",
    visited: "Finished (filled)",
    path: "On the final path (bright fill)",
    a: "Colour class 1 (circle)",
    b: "Colour class 2 (square)",
    walk: "On the random walk (dotted ring)",
  };
  const EDGE_WORDS = {
    idle: "Edge (thin line)",
    closed: "Wall, no passage (faint dots)",
    candidate: "Candidate (dashed)",
    current: "Being examined (extra thick)",
    tree: "In the tree (thick solid)",
    rejected: "Rejected (crossed out)",
    path: "On the final path (double line)",
    walk: "Random walk (dotted)",
    selected: "Selected (thick solid)",
    off: "Not selected (thin dashes)",
    cycle: "Part of a cycle (crossed)",
  };

  function append(parent, kids) {
    for (const kid of kids) {
      if (kid === null || kid === undefined || kid === false) continue;
      if (Array.isArray(kid)) append(parent, kid);
      else parent.appendChild(typeof kid === "object" ? kid : document.createTextNode(String(kid)));
    }
    return parent;
  }

  function setProps(el, props) {
    for (const key of Object.keys(props || {})) {
      const value = props[key];
      if (value === null || value === undefined || value === false) continue;
      if (key === "text") el.textContent = value;
      else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
      else el.setAttribute(key, value === true ? "" : String(value));
    }
    return el;
  }

  /** Create an HTML element: h("p", {class: "x"}, "text", child). */
  function h(tag, props, ...kids) {
    return append(setProps(document.createElement(tag), props), kids);
  }

  /** Create an SVG element. */
  function s(tag, props, ...kids) {
    return append(setProps(document.createElementNS(SVG_NS, tag), props), kids);
  }

  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
  }

  /** The signature corner brackets, added to a .bracket-frame element. */
  function corners() {
    return ["tl", "tr", "bl", "br"].map((c) => h("span", { class: "corner " + c, "aria-hidden": "true" }));
  }

  function median(values) {
    const sorted = values.slice().sort((a, b) => a - b);
    return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  }

  /* Turn abstract layout units into viewBox units. */
  function layout(graph) {
    const nodes = graph.nodes;
    const isGrid = nodes.every((n) => Number.isInteger(n.r) && Number.isInteger(n.c) && !n.label);
    const longLabels = nodes.some((n) => n.label && String(n.label).length > 3);
    const lengths = graph.edges.map((e) => Math.hypot(nodes[e.u].x - nodes[e.v].x, nodes[e.u].y - nodes[e.v].y)).filter((d) => d > 0);
    let closest = Infinity;
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
        if (d > 0 && d < closest) closest = d;
      }
    }
    if (!Number.isFinite(closest)) closest = 1;
    const typical = median(lengths) || closest;
    const weighted = graph.edges.some((e) => e.w !== 1);
    const scale = Math.max((isGrid ? (weighted ? 112 : 100) : (weighted ? 175 : 140)) / typical, 78 / closest);
    const radius = isGrid ? 19 : longLabels ? 17 : 25;
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const points = nodes.map((n) => ({ x: (n.x - minX) * scale, y: (n.y - minY) * scale }));
    const maxX = Math.max(...points.map((p) => p.x));
    const maxY = Math.max(...points.map((p) => p.y));
    const side = radius + (longLabels ? 44 : 30);
    const axis = isGrid && nodes.length > 1 ? 30 : 0;
    const box = {
      x: -side - axis,
      y: -side - axis,
      w: maxX + 2 * side + axis,
      h: maxY + 2 * side + axis + (longLabels ? 12 : 0),
    };
    return { points, radius, box, isGrid, longLabels, axis, side };
  }

  function weightWidth(w) {
    return 18 + String(w).length * 12;
  }

  function placeLine(line, a, b) {
    line.setAttribute("x1", a.x);
    line.setAttribute("y1", a.y);
    line.setAttribute("x2", b.x);
    line.setAttribute("y2", b.y);
    return line;
  }

  function along(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function crossPath(p, size) {
    return `M${p.x - size} ${p.y - size}L${p.x + size} ${p.y + size}M${p.x + size} ${p.y - size}L${p.x - size} ${p.y + size}`;
  }

  /* The shared parts of a drawn edge, also used by the legend swatches. */
  function edgeParts(a, b, crossAt, crossSize) {
    return [
      placeLine(s("line", { class: "edge__halo" }), a, b),
      placeLine(s("line", { class: "edge__casing" }), a, b),
      placeLine(s("line", { class: "edge__line" }), a, b),
      placeLine(s("line", { class: "edge__stripe" }), a, b),
      s("path", { class: "edge__cross", d: crossPath(along(a, b, crossAt), crossSize) }),
    ];
  }

  function nodeParts(radius) {
    const side = radius * 1.75;
    return [
      s("circle", { class: "node__focus", r: radius + 11 }),
      s("circle", { class: "node__ring", r: radius + 7 }),
      s("circle", { class: "node__shape", r: radius }),
      s("rect", { class: "node__square", x: -side / 2, y: -side / 2, width: side, height: side }),
    ];
  }

  /* Badge directions in order of preference, in degrees (0 = right, -90 = up). */
  const BADGE_ANGLES = [-45, -135, -90, 45, 135, 90, 0, 180];

  function overlap(a, b) {
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? w * h : 0;
  }

  /* Pick the spot around a vertex that hides the least: weights count most,
     then other vertices and badges, then the edges leaving this vertex. */
  function placeBadge(centre, width, height, radius, box, obstacles, rays) {
    let best = null;
    BADGE_ANGLES.forEach((degrees, order) => {
      const angle = (degrees * Math.PI) / 180;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const cx = centre.x + dx * (radius + 4 + width * 0.3);
      const cy = centre.y + dy * (radius + 12);
      const x = Math.min(Math.max(cx - width / 2, box.x + 2), box.x + box.w - width - 2);
      const y = Math.min(Math.max(cy - height / 2, box.y + 2), box.y + box.h - height - 2);
      const rect = { x, y, w: width, h: height };
      let cost = order * 4;
      for (const item of obstacles) cost += overlap(rect, item) * item.cost;
      for (const ray of rays) {
        for (let t = radius + 6; t < radius + 46; t += 8) {
          const px = centre.x + ray.x * t;
          const py = centre.y + ray.y * t;
          if (px > x && px < x + width && py > y && py < y + height) cost += 45;
        }
      }
      if (!best || cost < best.cost) best = { x, y, w: width, h: height, cost };
    });
    return best;
  }

  /**
   * Draw a graph once, then change its look with update(). Elements are never
   * rebuilt, so keyboard focus stays where it is.
   *   options.engine   LearnEngine, for names
   *   options.onPick   (kind, id) => void
   *   options.words    {node: {state: words}, edge: {...}} replacing the default state names
   */
  function createGraphView(graph, options) {
    const engine = options.engine;
    const nodeWords = Object.assign({}, NODE_WORDS, options.words && options.words.node);
    const edgeWords = Object.assign({}, EDGE_WORDS, options.words && options.words.edge);
    const geo = layout(graph);
    const { points, radius, box } = geo;
    const weighted = graph.edges.some((e) => e.w !== 1);
    const nodeName = (id) => String(engine.name(graph, id));
    const edgeName = (id) => String(engine.edgeName(graph, id));

    const axisLayer = s("g", { class: "layer-axis", "aria-hidden": "true" });
    const edgeLayer = s("g", { class: "layer-edges" });
    const weightLayer = s("g", { class: "layer-weights", "aria-hidden": "true" });
    const nodeLayer = s("g", { class: "layer-nodes" });
    const badgeLayer = s("g", { class: "layer-badges", "aria-hidden": "true" });
    const svg = s("svg", {
      class: "graph",
      viewBox: `${box.x} ${box.y} ${box.w} ${box.h}`,
      preserveAspectRatio: "xMidYMid meet",
      role: "group",
      "aria-label": `Graph with ${graph.nodes.length} vertices and ${graph.edges.length} edges`,
    }, axisLayer, edgeLayer, weightLayer, nodeLayer, badgeLayer);
    svg.style.maxWidth = Math.round(Math.max(box.w * 1.05, 260)) + "px";

    if (geo.isGrid && geo.axis) {
      const cols = new Map();
      const rows = new Map();
      graph.nodes.forEach((n, i) => { cols.set(n.c, points[i].x); rows.set(n.r, points[i].y); });
      for (const [c, x] of cols) axisLayer.appendChild(s("text", { class: "axis", x, y: -geo.side - 6, text: c }));
      for (const [r, y] of rows) axisLayer.appendChild(s("text", { class: "axis", x: -geo.side - 10, y, text: r }));
    }

    const edgeEls = graph.edges.map((edge) => {
      const a = points[edge.u];
      const b = points[edge.v];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const trim = Math.min((radius + 8) / length, 0.34);
      const hit = placeLine(s("line", { class: "edge__hit" }), along(a, b, trim), along(a, b, 1 - trim));
      const title = s("title");
      const group = s("g", { class: "edge", "data-kind": "edge", "data-id": edge.id, "data-state": "idle" },
        title, edgeParts(a, b, weighted ? 0.27 : 0.5, 10), hit);
      edgeLayer.appendChild(group);
      let weight = null;
      if (weighted) {
        const mid = along(a, b, 0.5);
        const width = weightWidth(edge.w);
        weight = s("g", { class: "weight", "data-state": "idle" },
          s("rect", { x: mid.x - width / 2, y: mid.y - 15, width, height: 30 }),
          s("text", { x: mid.x, y: mid.y, text: edge.w }));
        weightLayer.appendChild(weight);
      }
      return { group, title, weight, centre: along(a, b, 0.5) };
    });

    const nodeEls = graph.nodes.map((node, i) => {
      const p = points[i];
      const title = s("title");
      const label = node.label ? String(node.label) : "";
      const group = s("g", {
        class: "node" + (geo.longLabels ? " node--below" : ""),
        "data-kind": "node", "data-id": node.id, "data-state": "idle",
        transform: `translate(${p.x} ${p.y})`,
      }, title, nodeParts(radius),
      label ? s("text", { class: "node__label", x: 0, y: geo.longLabels ? radius + 24 : 0, text: label }) : null,
      s("circle", { class: "node__hit", r: radius + 9 }));
      nodeLayer.appendChild(group);
      const badgeRect = s("rect", { height: 26 });
      const badgeText = s("text");
      const badge = s("g", { class: "badge" }, badgeRect, badgeText);
      badge.style.display = "none";
      badgeLayer.appendChild(badge);
      return { group, title, badge, badgeRect, badgeText, centre: p };
    });

    let pickable = { node: false, edge: false };

    /* Things a badge should not cover. */
    const solid = points.map((p) => ({ x: p.x - radius, y: p.y - radius, w: 2 * radius, h: 2 * radius, cost: 3 }));
    const rays = points.map(() => []);
    graph.edges.forEach((edge) => {
      const a = points[edge.u];
      const b = points[edge.v];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      rays[edge.u].push({ x: (b.x - a.x) / length, y: (b.y - a.y) / length });
      rays[edge.v].push({ x: (a.x - b.x) / length, y: (a.y - b.y) / length });
      if (weighted) {
        const mid = along(a, b, 0.5);
        const width = weightWidth(edge.w);
        solid.push({ x: mid.x - width / 2, y: mid.y - 15, w: width, h: 30, cost: 6 });
      }
    });
    if (geo.axis) {
      graph.nodes.forEach((n, i) => {
        solid.push({ x: points[i].x - 8, y: -geo.side - 16, w: 16, h: 22, cost: 4 });
        solid.push({ x: -geo.side - 20, y: points[i].y - 11, w: 22, h: 22, cost: 4 });
      });
    }
    if (geo.longLabels) {
      graph.nodes.forEach((n, i) => {
        const width = String(n.label || "").length * 11;
        solid.push({ x: points[i].x - width / 2, y: points[i].y + radius + 12, w: width, h: 24, cost: 4 });
      });
    }

    function pickTarget(event) {
      const group = event.target && event.target.closest ? event.target.closest("[data-kind]") : null;
      if (!group || !svg.contains(group)) return null;
      const kind = group.getAttribute("data-kind");
      return pickable[kind] ? { group, kind, id: Number(group.getAttribute("data-id")) } : null;
    }

    function pick(target) {
      if (target && options.onPick) options.onPick(target.kind, target.id);
    }

    /* Arrow keys move focus to the nearest item of the same kind in that direction. */
    function moveFocus(target, dx, dy) {
      const list = target.kind === "node" ? nodeEls : edgeEls;
      const from = list[target.id].centre;
      let best = null;
      let bestScore = Infinity;
      list.forEach((item, i) => {
        if (i === target.id) return;
        const ox = item.centre.x - from.x;
        const oy = item.centre.y - from.y;
        const forward = ox * dx + oy * dy;
        if (forward <= 1) return;
        const score = forward + 2 * Math.abs(ox * dy - oy * dx);
        if (score < bestScore) { bestScore = score; best = item; }
      });
      if (best) best.group.focus();
    }

    svg.addEventListener("click", (event) => pick(pickTarget(event)));
    svg.addEventListener("keydown", (event) => {
      const target = pickTarget(event);
      if (!target || event.ctrlKey || event.metaKey || event.altKey) return;
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (!event.repeat) pick(target);
      } else if (arrows[event.key]) {
        event.preventDefault();
        moveFocus(target, ...arrows[event.key]);
      }
    });

    function makeControl(el, on, label, pressed) {
      if (on) {
        el.setAttribute("tabindex", "0");
        el.setAttribute("role", "button");
        el.setAttribute("aria-label", label);
      } else {
        el.removeAttribute("tabindex");
        el.removeAttribute("role");
        el.removeAttribute("aria-label");
      }
      if (on && pressed !== null) el.setAttribute("aria-pressed", String(pressed));
      else el.removeAttribute("aria-pressed");
    }

    /**
     * view = { nodes, edges, badges: {id: ...}, open: Set|null,
     *          pick: "node"|"edge"|null, pressed: Set|null }
     */
    function update(view) {
      const nodes = view.nodes || {};
      const edges = view.edges || {};
      const badges = view.badges || {};
      pickable = { node: view.pick === "node", edge: view.pick === "edge" };
      svg.setAttribute("data-pick", view.pick || "none");

      graph.edges.forEach((edge, i) => {
        const el = edgeEls[i];
        let state = edges[edge.id];
        if (!EDGE_STATES.includes(state)) state = view.open && !view.open.has(edge.id) ? "closed" : "idle";
        el.group.setAttribute("data-state", state);
        if (el.weight) el.weight.setAttribute("data-state", state);
        const label = `Edge ${edgeName(edge.id)}${weighted ? ", weight " + edge.w : ""}` +
          (state === "idle" ? "" : ", " + edgeWords[state].replace(/ \(.*\)/, "").toLowerCase());
        el.title.textContent = label;
        makeControl(el.group, pickable.edge, label, view.pressed ? view.pressed.has(edge.id) : null);
      });

      const obstacles = solid.slice();
      graph.nodes.forEach((node, i) => {
        const el = nodeEls[i];
        const state = NODE_STATES.includes(nodes[node.id]) ? nodes[node.id] : "idle";
        const badge = badges[node.id] === undefined || badges[node.id] === null ? "" : String(badges[node.id]);
        el.group.setAttribute("data-state", state);
        const label = `Vertex ${nodeName(node.id)}` +
          (state === "idle" ? "" : ", " + nodeWords[state].replace(/ \(.*\)/, "").toLowerCase()) +
          (badge ? ", marked " + badge : "");
        el.title.textContent = label;
        makeControl(el.group, pickable.node, label, null);
        if (!badge) { el.badge.style.display = "none"; return; }
        const text = badge.length > 12 ? badge.slice(0, 11) + "~" : badge;
        const width = 12 + text.length * 11.5;
        const spot = placeBadge(el.centre, width, 26, radius, box, obstacles, rays[i]);
        obstacles.push({ x: spot.x, y: spot.y, w: spot.w, h: spot.h, cost: 5 });
        el.badge.style.display = "";
        el.badgeRect.setAttribute("x", spot.x);
        el.badgeRect.setAttribute("y", spot.y);
        el.badgeRect.setAttribute("width", width);
        el.badgeText.setAttribute("x", spot.x + width / 2);
        el.badgeText.setAttribute("y", spot.y + 13);
        el.badgeText.textContent = text;
      });
    }

    return { el: svg, update, name: nodeName, edgeName, weighted };
  }

  function swatch(kind, state) {
    let drawing;
    if (kind === "edge") {
      drawing = s("g", { class: "edge", "data-state": state }, edgeParts({ x: 4, y: 20 }, { x: 76, y: 20 }, 0.5, 9));
    } else {
      drawing = s("g", { class: "node", "data-state": state, transform: "translate(40 20)" }, nodeParts(11));
    }
    return s("svg", { class: "graph swatch", viewBox: "0 0 80 40", "aria-hidden": "true", focusable: "false" }, drawing);
  }

  /** items = [{kind: "node"|"edge", state}] */
  function legend(items) {
    return h("ul", { class: "legend" }, items.map((item) => {
      const words = item.kind === "node" ? NODE_WORDS : EDGE_WORDS;
      return h("li", null, swatch(item.kind, item.state), h("span", { text: item.label || words[item.state] || item.state }));
    }));
  }

  const api = { h, s, clear, corners, createGraphView, legend, NODE_STATES, EDGE_STATES };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LearnView = api;
})(typeof window !== "undefined" ? window : globalThis);
