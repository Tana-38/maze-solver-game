/*
 * LearnEngine: the graph theory behind the Learn modules.
 *
 * A Graph is { nodes: [{id, x, y, label?, r?, c?}], edges: [{id, u, v, w}] } with
 * node.id and edge.id equal to their array index. Graphs are undirected and
 * simple, and every weight is a positive integer.
 *
 * Every function is pure: inputs are never changed, and invalid input throws an
 * Error with a readable message. The trace* functions run an algorithm and
 * record one full picture (a Step) for every decision it makes.
 */
(function (root) {
  "use strict";

  const MAX_GRID = 40;          // gridGraph / mazeGraph side length
  const MAX_IMPORT = 100;       // fromMaze side length
  const MAX_COUNT_NODES = 64;   // countSpanningTrees
  const MAX_STEPS = 1500;       // longest trace handed to the UI
  const STATE_BUDGET = 2e6;     // limits (steps x graph size) on very large graphs
  const PANEL_ITEMS = 14;

  /* ------------------------------------------------------------------ */
  /* Validation                                                          */
  /* ------------------------------------------------------------------ */

  function fail(message) {
    throw new Error("LearnEngine: " + message);
  }

  function isIndex(value, length) {
    return Number.isInteger(value) && value >= 0 && value < length;
  }

  function checkGraph(graph) {
    if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
      fail("a graph needs a nodes array and an edges array");
    }
    const n = graph.nodes.length;
    if (n === 0) fail("a graph needs at least one vertex");
    for (let i = 0; i < n; i++) {
      const node = graph.nodes[i];
      if (!node || node.id !== i) fail("node ids must equal their position (problem at index " + i + ")");
    }
    const seen = new Set();
    for (let i = 0; i < graph.edges.length; i++) {
      const e = graph.edges[i];
      if (!e || e.id !== i) fail("edge ids must equal their position (problem at index " + i + ")");
      if (!isIndex(e.u, n) || !isIndex(e.v, n)) fail("edge " + i + " joins a vertex that does not exist");
      if (e.u === e.v) fail("edge " + i + " is a self loop");
      if (!Number.isInteger(e.w) || e.w <= 0) fail("edge " + i + " needs a positive integer weight");
      const key = Math.min(e.u, e.v) * n + Math.max(e.u, e.v);
      if (seen.has(key)) fail("edge " + i + " is a duplicate");
      seen.add(key);
    }
  }

  /** Validate the graph and return a fresh copy of the chosen edge ids (default: all). */
  function checkEdges(graph, edgeIds) {
    checkGraph(graph);
    if (edgeIds === undefined || edgeIds === null) return graph.edges.map((e) => e.id);
    if (typeof edgeIds === "string" || typeof edgeIds[Symbol.iterator] !== "function") {
      fail("edgeIds must be a list of edge ids");
    }
    const ids = Array.from(edgeIds);
    const seen = new Set();
    for (const id of ids) {
      if (!isIndex(id, graph.edges.length)) fail("unknown edge id " + String(id));
      if (seen.has(id)) fail("edge id " + id + " is listed twice");
      seen.add(id);
    }
    return ids;
  }

  function checkNode(graph, id, what) {
    if (!isIndex(id, graph.nodes.length)) fail(what + " must be a vertex id, got " + String(id));
    return id;
  }

  function checkGoal(graph, goal) {
    return goal === null || goal === undefined ? null : checkNode(graph, goal, "goal");
  }

  function checkSide(value, what, max) {
    if (!Number.isInteger(value) || value < 1 || value > max) {
      fail(what + " must be a whole number from 1 to " + max + ", got " + String(value));
    }
    return value;
  }

  /* ------------------------------------------------------------------ */
  /* Names, randomness, small structures                                 */
  /* ------------------------------------------------------------------ */

  function name(graph, nodeId) {
    if (!graph || !Array.isArray(graph.nodes)) fail("a graph needs a nodes array");
    const node = graph.nodes[checkNode(graph, nodeId, "vertex")];
    if (node.label !== undefined && node.label !== null && node.label !== "") return String(node.label);
    if (Number.isInteger(node.r) && Number.isInteger(node.c)) return "(" + node.r + "," + node.c + ")";
    return String(node.id);
  }

  function edgeName(graph, edgeId) {
    if (!graph || !Array.isArray(graph.edges)) fail("a graph needs an edges array");
    if (!isIndex(edgeId, graph.edges.length)) fail("unknown edge id " + String(edgeId));
    const e = graph.edges[edgeId];
    return name(graph, e.u) + "-" + name(graph, e.v);
  }

  /** Deterministic generator (mulberry32). Returns numbers in [0, 1). */
  function rng(seed) {
    if (typeof seed !== "number" || !Number.isFinite(seed)) fail("seed must be a finite number");
    let a = Math.trunc(seed) >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pickFrom(list, random) {
    return list[Math.floor(random() * list.length)];
  }

  function unionFind(n) {
    const parent = Array.from({ length: n }, (_, i) => i);
    function find(x) {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    }
    return {
      find,
      union(a, b) {
        const x = find(a);
        const y = find(b);
        if (x === y) return false;
        parent[Math.max(x, y)] = Math.min(x, y); // the root is the smallest id in the set
        return true;
      },
    };
  }

  /** adj[u] = [{v, e}] over the chosen edges, ordered by neighbour id. */
  function adjacency(graph, ids) {
    const adj = graph.nodes.map(() => []);
    for (const id of ids) {
      const e = graph.edges[id];
      adj[e.u].push({ v: e.v, e: id });
      adj[e.v].push({ v: e.u, e: id });
    }
    for (const list of adj) list.sort((a, b) => a.v - b.v);
    return adj;
  }

  function other(graph, edgeId, nodeId) {
    const e = graph.edges[edgeId];
    return e.u === nodeId ? e.v : e.u;
  }

  function sumWeights(graph, ids) {
    let total = 0;
    for (const id of ids) total += graph.edges[id].w;
    return total;
  }

  function isWeighted(graph) {
    return graph.edges.some((e) => e.w !== 1);
  }

  function byWeight(graph) {
    return (a, b) => graph.edges[a].w - graph.edges[b].w || a - b;
  }

  function plural(count, word, many) {
    return count + " " + (count === 1 ? word : many || word + "s");
  }

  /* ------------------------------------------------------------------ */
  /* Building graphs                                                     */
  /* ------------------------------------------------------------------ */

  function buildGrid(rows, cols, weightOf) {
    const nodes = [];
    const edges = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) nodes.push({ id: r * cols + c, x: c, y: r, r, c });
    }
    function add(u, v) {
      edges.push({ id: edges.length, u, v, w: weightOf() });
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const id = r * cols + c;
        if (c + 1 < cols) add(id, id + 1);
        if (r + 1 < rows) add(id, id + cols);
      }
    }
    return { nodes, edges };
  }

  function gridGraph(rows, cols, options) {
    const { seed = 1, weighted = false } = options || {};
    checkSide(rows, "rows", MAX_GRID);
    checkSide(cols, "cols", MAX_GRID);
    const random = rng(seed);
    return buildGrid(rows, cols, weighted ? () => 1 + Math.floor(random() * 9) : () => 1);
  }

  const SAMPLES = {
    town: {
      nodes: [["A", 0, 1], ["B", 1, 0], ["C", 1, 2], ["D", 2, 1], ["E", 3, 0], ["F", 3, 2], ["G", 4, 1], ["H", 2, 3]],
      edges: [["AB", 4], ["AC", 8], ["BC", 11], ["BD", 9], ["CD", 7], ["BE", 12], ["DE", 2], ["DF", 6],
        ["EF", 14], ["EG", 10], ["FG", 5], ["CH", 1], ["FH", 13]],
    },
    square: {
      nodes: [["A", 0, 0], ["B", 2, 0], ["C", 2, 2], ["D", 0, 2]],
      edges: [["AB", 1], ["BC", 1], ["CD", 1], ["AD", 1], ["AC", 1]],
    },
    odd: {
      nodes: [["A", 0, 1], ["B", 1, 1], ["C", 2, 0], ["D", 3, 0.5], ["E", 3, 1.5], ["F", 2, 2], ["G", 4, 1.5]],
      edges: [["AB", 1], ["BC", 1], ["CD", 1], ["DE", 1], ["EF", 1], ["BF", 1], ["EG", 1]],
    },
    split: {
      nodes: [["A", 0, 0], ["B", 1, 1], ["C", 0, 2], ["D", 2.5, 0], ["E", 4, 0], ["F", 4, 2], ["G", 2.5, 2]],
      edges: [["AB", 1], ["BC", 1], ["AC", 1], ["DE", 1], ["EF", 1], ["FG", 1], ["DG", 1]],
    },
  };

  function sampleGraph(sample) {
    if (!Object.prototype.hasOwnProperty.call(SAMPLES, sample)) {
      fail("unknown sample graph " + String(sample) + " (use " + Object.keys(SAMPLES).join(", ") + ")");
    }
    const spec = SAMPLES[sample];
    const index = {};
    const nodes = spec.nodes.map(([label, x, y], id) => {
      index[label] = id;
      return { id, x, y, label };
    });
    const edges = spec.edges.map(([pair, w], id) => ({ id, u: index[pair[0]], v: index[pair[1]], w }));
    return { nodes, edges };
  }

  /** Randomized depth-first spanning forest of the component of `start`. */
  function randomDfsTree(graph, start, random) {
    const adj = adjacency(graph, graph.edges.map((e) => e.id));
    const visited = new Array(graph.nodes.length).fill(false);
    const stack = [start];
    const tree = [];
    visited[start] = true;
    while (stack.length) {
      const u = stack[stack.length - 1];
      const choices = adj[u].filter((a) => !visited[a.v]);
      if (!choices.length) {
        stack.pop();
        continue;
      }
      const next = pickFrom(choices, random);
      visited[next.v] = true;
      tree.push(next.e);
      stack.push(next.v);
    }
    return tree;
  }

  function mazeGraph(rows, cols, seed = 1, extraEdges = 0) {
    checkSide(rows, "rows", MAX_GRID);
    checkSide(cols, "cols", MAX_GRID);
    if (!Number.isInteger(extraEdges) || extraEdges < 0) fail("extraEdges must be a whole number, 0 or more");
    const graph = buildGrid(rows, cols, () => 1);
    const random = rng(seed);
    const open = randomDfsTree(graph, 0, random);
    const used = new Set(open);
    const walls = graph.edges.map((e) => e.id).filter((id) => !used.has(id));
    for (let k = 0; k < extraEdges && walls.length; k++) {
      const i = Math.floor(random() * walls.length);
      open.push(walls[i]);
      walls.splice(i, 1);
    }
    open.sort((a, b) => a - b);
    return { graph, open };
  }

  function fromMaze(maze) {
    if (!maze || typeof maze !== "object") fail("a maze description is required");
    const rows = checkSide(maze.rows, "maze rows", MAX_IMPORT);
    const cols = checkSide(maze.cols, "maze cols", MAX_IMPORT);
    for (const key of ["open_right", "open_down"]) {
      const table = maze[key];
      if (!Array.isArray(table) || table.length !== rows
        || table.some((row) => !Array.isArray(row) || row.length !== cols)) {
        fail("maze " + key + " must be a " + rows + " x " + cols + " table");
      }
    }
    for (let r = 0; r < rows; r++) {
      if (maze.open_right[r][cols - 1]) fail("maze has a passage leading off the right edge");
    }
    for (let c = 0; c < cols; c++) {
      if (maze.open_down[rows - 1][c]) fail("maze has a passage leading off the bottom edge");
    }
    const graph = buildGrid(rows, cols, () => 1);
    const open = graph.edges
      .filter((e) => {
        const { r, c } = graph.nodes[e.u];
        return Boolean(e.v === e.u + 1 && cols > 1 ? maze.open_right[r][c] : maze.open_down[r][c]);
      })
      .map((e) => e.id);
    return { graph, open };
  }

  /* ------------------------------------------------------------------ */
  /* Graph properties                                                    */
  /* ------------------------------------------------------------------ */

  function degrees(graph, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    const result = new Array(graph.nodes.length).fill(0);
    for (const id of ids) {
      result[graph.edges[id].u]++;
      result[graph.edges[id].v]++;
    }
    return result;
  }

  function componentsOf(graph, ids) {
    const sets = unionFind(graph.nodes.length);
    for (const id of ids) sets.union(graph.edges[id].u, graph.edges[id].v);
    const label = new Map();
    return graph.nodes.map((node) => {
      const rootId = sets.find(node.id);
      if (!label.has(rootId)) label.set(rootId, label.size);
      return label.get(rootId);
    });
  }

  function componentCount(graph, ids) {
    return componentsOf(graph, ids).reduce((max, k) => Math.max(max, k), 0) + 1;
  }

  function components(graph, edgeIds) {
    return componentsOf(graph, checkEdges(graph, edgeIds));
  }

  /** Edge ids of the unique path from `from` to `to` in a forest, or null. */
  function forestPath(graph, forest, from, to) {
    const adj = adjacency(graph, forest);
    const via = new Map([[from, null]]);
    const queue = [from];
    for (let head = 0; head < queue.length; head++) {
      const u = queue[head];
      for (const { v, e } of adj[u]) {
        if (!via.has(v)) {
          via.set(v, e);
          queue.push(v);
        }
      }
    }
    if (!via.has(to)) return null;
    const path = [];
    for (let x = to; x !== from; x = other(graph, via.get(x), x)) path.push(via.get(x));
    return path.reverse();
  }

  function findCycle(graph, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    const sets = unionFind(graph.nodes.length);
    const forest = [];
    for (const id of ids) {
      const { u, v } = graph.edges[id];
      if (!sets.union(u, v)) return forestPath(graph, forest, u, v).concat(id);
      forest.push(id);
    }
    return null;
  }

  function isSpanningTree(graph, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    const needed = graph.nodes.length - 1;
    const k = componentCount(graph, ids);
    // A forest has exactly |V| - k edges; any more means a cycle.
    const hasCycle = ids.length > graph.nodes.length - k;
    return { ok: ids.length === needed && k === 1, edges: ids.length, needed, components: k, hasCycle };
  }

  function spanningTreeFrom(graph, start = 0, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    checkNode(graph, start, "start");
    const adj = adjacency(graph, ids);
    const depth = new Array(graph.nodes.length).fill(-1);
    const tree = [];
    const queue = [start];
    depth[start] = 0;
    for (let head = 0; head < queue.length; head++) {
      const u = queue[head];
      for (const { v, e } of adj[u]) {
        if (depth[v] < 0) {
          depth[v] = depth[u] + 1;
          tree.push(e);
          queue.push(v);
        }
      }
    }
    const used = new Set(tree);
    return { tree, extra: ids.filter((id) => !used.has(id)), depth };
  }

  /** The cycle closed by edge `closing` in a search tree given as parent edges. */
  function cycleThrough(graph, via, closing) {
    const { u, v } = graph.edges[closing];
    function chain(x) {
      const nodes = [x];
      const edges = [];
      while (via[x] !== null) {
        edges.push(via[x]);
        x = other(graph, via[x], x);
        nodes.push(x);
      }
      return { nodes, edges };
    }
    const a = chain(u);
    const b = chain(v);
    const onA = new Map(a.nodes.map((x, i) => [x, i]));
    let j = 0;
    while (!onA.has(b.nodes[j])) j++;
    const i = onA.get(b.nodes[j]);
    return a.edges.slice(0, i).concat(b.edges.slice(0, j).reverse(), closing);
  }

  function isBipartite(graph, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    const adj = adjacency(graph, ids);
    const colors = new Array(graph.nodes.length).fill(-1);
    const via = new Array(graph.nodes.length).fill(null);
    let oddCycle = null;
    for (const node of graph.nodes) {
      if (colors[node.id] >= 0) continue;
      colors[node.id] = 0;
      const queue = [node.id];
      for (let head = 0; head < queue.length; head++) {
        const u = queue[head];
        for (const { v, e } of adj[u]) {
          if (colors[v] < 0) {
            colors[v] = 1 - colors[u];
            via[v] = e;
            queue.push(v);
          } else if (colors[v] === colors[u] && !oddCycle) {
            oddCycle = cycleThrough(graph, via, e);
          }
        }
      }
    }
    return { ok: oddCycle === null, colors, oddCycle };
  }

  function laplacian(graph, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    const n = graph.nodes.length;
    const L = Array.from({ length: n }, () => new Array(n).fill(0));
    for (const id of ids) {
      const { u, v } = graph.edges[id];
      L[u][u] += 1;
      L[v][v] += 1;
      L[u][v] -= 1;
      L[v][u] -= 1;
    }
    return L;
  }

  /** Kirchhoff's Matrix-Tree theorem, evaluated exactly with Bareiss elimination. */
  function countSpanningTrees(graph, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    const n = graph.nodes.length;
    if (n > MAX_COUNT_NODES) fail("counting spanning trees is limited to " + MAX_COUNT_NODES + " vertices");
    if (n === 1) return 1n;
    if (componentCount(graph, ids) > 1) return 0n;
    // Delete the last row and column of the Laplacian.
    const M = laplacian(graph, ids).slice(0, n - 1).map((row) => row.slice(0, n - 1).map((x) => BigInt(x)));
    const k = n - 1;
    let previous = 1n;
    let sign = 1n;
    for (let i = 0; i < k - 1; i++) {
      if (M[i][i] === 0n) {
        let swap = i + 1;
        while (swap < k && M[swap][i] === 0n) swap++;
        if (swap === k) return 0n;
        [M[i], M[swap]] = [M[swap], M[i]];
        sign = -sign;
      }
      for (let r = i + 1; r < k; r++) {
        for (let c = i + 1; c < k; c++) {
          M[r][c] = (M[r][c] * M[i][i] - M[r][i] * M[i][c]) / previous; // always divides exactly
        }
      }
      previous = M[i][i];
    }
    return sign * M[k - 1][k - 1];
  }

  function totalWeight(graph, edgeIds) {
    return sumWeights(graph, checkEdges(graph, edgeIds));
  }

  function mstWeight(graph) {
    const ids = checkEdges(graph).sort(byWeight(graph));
    const sets = unionFind(graph.nodes.length);
    let total = 0;
    let used = 0;
    for (const id of ids) {
      if (sets.union(graph.edges[id].u, graph.edges[id].v)) {
        total += graph.edges[id].w;
        used++;
      }
    }
    if (used !== graph.nodes.length - 1) fail("a disconnected graph has no spanning tree, so no minimum weight");
    return total;
  }

  /* ------------------------------------------------------------------ */
  /* Trace recording                                                     */
  /* ------------------------------------------------------------------ */

  function capItems(items) {
    if (items.length <= PANEL_ITEMS) return items.slice();
    const shown = items.slice(0, PANEL_ITEMS - 1);
    shown.push("+" + (items.length - shown.length) + " more");
    return shown;
  }

  function makeStep(text, why, nodes, edges, badges, panels, predict) {
    const step = {
      text,
      why,
      nodes,
      edges,
      badges: badges || {},
      panels: (panels || []).map(([title, items]) => ({ title, items: capItems(items) })),
    };
    if (predict && predict.answers.length) step.predict = predict;
    return step;
  }

  function ask(kind, question, answers) {
    return { kind, question, answers: answers.slice() };
  }

  function stepBudget(graph) {
    const size = graph.nodes.length + graph.edges.length;
    return Math.min(MAX_STEPS, Math.max(150, Math.floor(STATE_BUDGET / size)));
  }

  /**
   * Collects steps. `expected` is an upper bound on the number of middle steps;
   * when it exceeds the budget only every k-th one is kept (and predictions,
   * which refer to the very next decision, are dropped).
   */
  function recorder(graph, expected) {
    const stride = Math.max(1, Math.ceil(expected / (stepBudget(graph) - 2)));
    const steps = [];
    let count = 0;
    function keep(step) {
      if (stride > 1) delete step.predict;
      steps.push(step);
    }
    return {
      steps,
      first(step) {
        if (stride > 1) step.text += " This graph is large, so only every " + stride + "th step is shown.";
        keep(step);
      },
      middle(build) {
        if (count++ % stride === 0) keep(build());
      },
      last(step) {
        keep(step);
      },
    };
  }

  /* ------------------------------------------------------------------ */
  /* Searches: BFS, DFS, Dijkstra, A*                                    */
  /* ------------------------------------------------------------------ */

  function pathTo(graph, via, goal) {
    const nodes = [goal];
    const edges = [];
    for (let x = goal; via[x] !== null;) {
      edges.push(via[x]);
      x = other(graph, via[x], x);
      nodes.push(x);
    }
    return { nodes: nodes.reverse(), edges: edges.reverse() };
  }

  function nameList(graph, ids) {
    return ids.map((id) => name(graph, id));
  }

  function joinNames(graph, ids) {
    const names = nameList(graph, ids.slice(0, 6));
    if (ids.length > 6) names.push((ids.length - 6) + " more");
    return names.join(", ");
  }

  function pathText(graph, nodes) {
    if (nodes.length <= 12) return nameList(graph, nodes).join(" -> ");
    return nameList(graph, nodes.slice(0, 6)).join(" -> ") + " -> ... -> "
      + nameList(graph, nodes.slice(-4)).join(" -> ");
  }

  /** Final picture shared by all searches. */
  function searchEnd(graph, info) {
    const { start, goal, found, order, via, tree, badges, panels, doneText, why } = info;
    const nodes = {};
    const edges = {};
    for (const v of order) nodes[v] = "visited";
    for (const e of tree) edges[e] = "tree";
    let path = null;
    let cost = null;
    let text = doneText;
    if (found) {
      const p = pathTo(graph, via, goal);
      path = p.nodes;
      cost = sumWeights(graph, p.edges);
      for (const v of p.nodes) nodes[v] = "path";
      for (const e of p.edges) edges[e] = "path";
      text = "Finished. Path from " + name(graph, start) + " to " + name(graph, goal) + ": "
        + pathText(graph, p.nodes) + " (" + plural(p.edges.length, "edge")
        + (isWeighted(graph) ? ", total weight " + cost : "") + "). "
        + plural(order.length, "vertex", "vertices") + " processed.";
    } else if (goal !== null) {
      text = "Finished. " + name(graph, goal) + " cannot be reached from " + name(graph, start)
        + ": they are in different connected components.";
    }
    const step = makeStep(text, why, nodes, edges, badges, panels);
    return { step, result: { order: order.slice(), path, tree: tree.slice(), cost } };
  }

  function traceBFS(graph, start, goal = null, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    checkNode(graph, start, "start");
    goal = checkGoal(graph, goal);
    const n = graph.nodes.length;
    const adj = adjacency(graph, ids);
    const layer = new Array(n).fill(-1);
    const via = new Array(n).fill(null);
    const done = new Array(n).fill(false);
    const rejected = new Set();
    const queue = [start];
    const order = [];
    layer[start] = 0;
    const rec = recorder(graph, n);

    function badges() {
      const out = {};
      for (let v = 0; v < n; v++) if (layer[v] >= 0) out[v] = String(layer[v]);
      return out;
    }
    function panels() {
      return [["Queue (front first)", nameList(graph, queue)], ["Visit order", nameList(graph, order)]];
    }
    function picture(current) {
      const nodes = {};
      const edges = {};
      for (const e of rejected) edges[e] = "rejected";
      for (const v of order) {
        nodes[v] = "visited";
        if (via[v] !== null) edges[via[v]] = "tree";
      }
      for (const v of queue) {
        nodes[v] = "frontier";
        if (via[v] !== null) edges[via[v]] = "candidate";
      }
      if (current !== null) {
        nodes[current] = "current";
        if (via[current] !== null) edges[via[current]] = "current";
      }
      return { nodes, edges };
    }

    const initial = picture(null);
    rec.first(makeStep(
      "Start at " + name(graph, start) + ". It is the only vertex in the queue, in layer 0."
        + (goal !== null ? " The goal is " + name(graph, goal) + "." : ""),
      "Breadth-first search uses a first in, first out queue, so it explores the graph in layers of increasing distance (number of edges) from the start.",
      initial.nodes, initial.edges, badges(), panels()));

    let found = false;
    while (queue.length && !found) {
      const u = queue.shift();
      order.push(u);
      done[u] = true;
      found = u === goal;
      const added = [];
      if (!found) {
        for (const { v, e } of adj[u]) {
          if (layer[v] < 0) {
            layer[v] = layer[u] + 1;
            via[v] = e;
            queue.push(v);
            added.push(v);
          } else if (via[u] !== e && via[v] !== e) {
            rejected.add(e);
          }
        }
      }
      rec.middle(() => {
        const p = picture(u);
        let text = "Take " + name(graph, u) + " (layer " + layer[u] + ") from the front of the queue. ";
        if (found) text += "It is the goal, so the search stops.";
        else if (added.length) text += "Add its undiscovered neighbours " + joinNames(graph, added) + " to the back, in layer " + (layer[u] + 1) + ".";
        else text += "It has no undiscovered neighbours.";
        const why = found
          ? "The first time BFS reaches a vertex is by a path with the fewest possible edges."
          : added.length
            ? "Each newly discovered vertex remembers the edge that found it. Those edges form a tree (the BFS tree)."
            : "An edge to an already discovered vertex is skipped: using it in the tree would close a cycle.";
        return makeStep(text, why, p.nodes, p.edges, badges(), panels(),
          !found && queue.length ? ask("node", "Which vertex does BFS take from the queue next?", [queue[0]]) : null);
      });
    }

    const tree = [];
    for (let v = 0; v < n; v++) if (via[v] !== null) tree.push(via[v]);
    const discovered = order.concat(queue);
    const end = searchEnd(graph, {
      start, goal, found, order, via, tree, badges: badges(), panels: panels(),
      doneText: "Finished. BFS reached " + plural(discovered.length, "vertex", "vertices") + " of " + n
        + " from " + name(graph, start) + " using " + plural(tree.length, "tree edge") + ".",
      why: "The tree edges form a spanning tree of the start's connected component: k vertices joined by k - 1 edges. Its paths use the fewest edges possible.",
    });
    rec.last(end.step);
    return { steps: rec.steps, result: end.result };
  }

  function traceDFS(graph, start, goal = null, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    checkNode(graph, start, "start");
    goal = checkGoal(graph, goal);
    const n = graph.nodes.length;
    const adj = adjacency(graph, ids);
    const via = new Array(n).fill(null);
    const number = new Array(n).fill(0);
    const rejected = new Set();
    const stack = [start];
    const order = [start];
    const tree = [];
    number[start] = 1;
    const rec = recorder(graph, 2 * n);

    function badges() {
      const out = {};
      for (const v of order) out[v] = String(number[v]);
      return out;
    }
    function panels() {
      return [["Stack (top first)", nameList(graph, stack.slice().reverse())], ["Visit order", nameList(graph, order)]];
    }
    function picture(current) {
      const nodes = {};
      const edges = {};
      for (const e of rejected) edges[e] = "rejected";
      for (const v of order) nodes[v] = "visited";
      for (const e of tree) edges[e] = "tree";
      for (const v of stack) nodes[v] = "frontier";
      if (current !== null) {
        nodes[current] = "current";
        if (via[current] !== null) edges[via[current]] = "current";
      }
      return { nodes, edges };
    }
    const unvisited = (u) => adj[u].filter((a) => !number[a.v]);
    function scan(u) {
      for (const { v, e } of adj[u]) if (number[v] && via[u] !== e && via[v] !== e) rejected.add(e);
    }
    function prediction() {
      const top = stack[stack.length - 1];
      const choices = unvisited(top);
      if (choices.length) {
        return ask("node", "Which vertex can DFS visit next from " + name(graph, top) + "?", choices.map((a) => a.v));
      }
      if (stack.length > 1) {
        return ask("node", name(graph, top) + " is a dead end. Which vertex does DFS go back to?", [stack[stack.length - 2]]);
      }
      return null;
    }

    scan(start);
    const initial = picture(start);
    rec.first(makeStep(
      "Start at " + name(graph, start) + " and push it on the stack."
        + (goal !== null ? " The goal is " + name(graph, goal) + "." : ""),
      "Depth-first search uses a last in, first out stack: it follows one route as far as it can before backing up.",
      initial.nodes, initial.edges, badges(), panels(), goal === start ? null : prediction()));

    let found = goal === start;
    while (stack.length && !found) {
      const u = stack[stack.length - 1];
      const choices = unvisited(u);
      if (choices.length) {
        const { v, e } = choices[0]; // smallest neighbour id first
        via[v] = e;
        tree.push(e);
        order.push(v);
        number[v] = order.length;
        stack.push(v);
        scan(v);
        found = v === goal;
        rec.middle(() => {
          const p = picture(v);
          return makeStep(
            "From " + name(graph, u) + " go to its unvisited neighbour " + name(graph, v) + " and push it on the stack."
              + (found ? " It is the goal, so the search stops." : ""),
            found
              ? "DFS finds a path, but not necessarily the shortest one. In a tree (a perfect maze) there is only one path, so it is also the shortest."
              : "Going deeper adds one edge to a new vertex, so the DFS tree can never contain a cycle.",
            p.nodes, p.edges, badges(), panels(), found ? null : prediction());
        });
      } else {
        stack.pop();
        if (!stack.length) break;
        const back = stack[stack.length - 1];
        rec.middle(() => {
          const p = picture(back);
          return makeStep(
            name(graph, u) + " has no unvisited neighbour. Pop it and backtrack to " + name(graph, back) + ".",
            "Backtracking returns to the most recent vertex that may still have an unexplored edge.",
            p.nodes, p.edges, badges(), panels(), prediction());
        });
      }
    }

    const end = searchEnd(graph, {
      start, goal, found, order, via, tree, badges: badges(), panels: panels(),
      doneText: "Finished. DFS visited " + plural(order.length, "vertex", "vertices") + " of " + n
        + " from " + name(graph, start) + " using " + plural(tree.length, "tree edge") + ".",
      why: "The DFS tree is a spanning tree of the start's connected component: k vertices joined by k - 1 edges. Its paths need not be shortest paths.",
    });
    rec.last(end.step);
    return { steps: rec.steps, result: end.result };
  }

  /** Dijkstra, or A* when a heuristic h(v) is given. */
  function bestFirst(graph, start, goal, ids, h) {
    const star = h !== null;
    const n = graph.nodes.length;
    const adj = adjacency(graph, ids);
    const dist = new Array(n).fill(Infinity);
    const via = new Array(n).fill(null);
    const settled = new Array(n).fill(false);
    const open = new Set([start]);
    const order = [];
    const tree = [];
    dist[start] = 0;
    const est = (v) => (star ? h(v) : 0);
    const key = (v) => dist[v] + est(v);
    const show = (x) => String(Math.round(x * 100) / 100);
    const rec = recorder(graph, n);

    const sorted = () => Array.from(open).sort((a, b) => key(a) - key(b) || est(a) - est(b) || a - b);
    function badges() {
      const out = {};
      for (let v = 0; v < n; v++) {
        if (dist[v] === Infinity) out[v] = star ? "-" : "∞";
        else out[v] = star ? show(dist[v]) + "+" + show(est(v)) : show(dist[v]);
      }
      return out;
    }
    function panels() {
      const queue = sorted().map((v) => name(graph, v) + (star
        ? ": g=" + show(dist[v]) + " h=" + show(est(v)) + " f=" + show(key(v))
        : ": " + show(dist[v])));
      return [
        [star ? "Open set (lowest f first)" : "Priority queue (smallest first)", queue],
        ["Settled", order.map((v) => name(graph, v) + ": " + show(dist[v]))],
      ];
    }
    function picture(current) {
      const nodes = {};
      const edges = {};
      for (const v of order) nodes[v] = "visited";
      for (const e of tree) edges[e] = "tree";
      for (const v of open) {
        nodes[v] = "frontier";
        if (via[v] !== null) edges[via[v]] = "candidate";
      }
      if (current !== null) {
        nodes[current] = "current";
        if (via[current] !== null) edges[via[current]] = "current";
      }
      return { nodes, edges };
    }
    function prediction() {
      if (!open.size) return null;
      const best = Math.min(...Array.from(open, key));
      return ask("node",
        star ? "Which vertex does A* take next (lowest f = g + h)?" : "Which vertex does Dijkstra settle next?",
        Array.from(open).filter((v) => key(v) - best < 1e-9).sort((a, b) => a - b));
    }

    const initial = picture(null);
    rec.first(makeStep(
      "Start at " + name(graph, start) + " with distance 0. Every other vertex is still unknown."
        + (goal !== null ? " The goal is " + name(graph, goal) + "." : "")
        + (star ? " Each badge reads g+h: cost so far plus the estimated cost to the goal." : ""),
      star
        ? "A* orders vertices by f = g + h. Here h is the Manhattan distance to the goal times a lower bound on the cost per grid step, so it never overestimates."
        : "Dijkstra's algorithm keeps a tentative distance for each vertex and always settles the smallest one next. It needs weights that are not negative.",
      initial.nodes, initial.edges, badges(), panels()));

    let found = false;
    while (open.size && !found) {
      const u = sorted()[0];
      open.delete(u);
      settled[u] = true;
      order.push(u);
      if (via[u] !== null) tree.push(via[u]);
      found = u === goal;
      const improved = [];
      if (!found) {
        for (const { v, e } of adj[u]) {
          if (settled[v]) continue;
          const alt = dist[u] + graph.edges[e].w;
          if (alt < dist[v]) {
            dist[v] = alt;
            via[v] = e;
            open.add(v);
            improved.push(v);
          }
        }
      }
      rec.middle(() => {
        const p = picture(u);
        let text = "Settle " + name(graph, u) + " at distance " + show(dist[u])
          + (star ? " (f = " + show(dist[u]) + " + " + show(est(u)) + " = " + show(key(u)) + ")" : "") + ". ";
        if (found) text += "It is the goal, so the search stops.";
        else if (improved.length) {
          text += "Relax its edges: " + improved.slice(0, 6).map((v) => name(graph, v) + " becomes " + show(dist[v])).join(", ")
            + (improved.length > 6 ? ", and " + (improved.length - 6) + " more" : "") + ".";
        } else text += "None of its edges gives a neighbour a shorter distance.";
        const why = found
          ? "Once the goal is settled its distance is final: no cheaper route can still be waiting in the queue."
          : star
            ? "Because h never overestimates and drops by at most the edge weight along each edge, a vertex taken from the open set already has its shortest distance g."
            : "With non-negative weights, the smallest tentative distance cannot be improved later, so it is final. Relaxing an edge means checking whether going through this vertex is shorter.";
        return makeStep(text, why, p.nodes, p.edges, badges(), panels(), found ? null : prediction());
      });
    }

    const end = searchEnd(graph, {
      start, goal, found, order, via, tree, badges: badges(), panels: panels(),
      doneText: "Finished. Shortest distances are known for " + plural(order.length, "vertex", "vertices") + " of " + n + ".",
      why: star
        ? "A* returns a shortest path, like Dijkstra, and the estimate steers it towards the goal so it often settles fewer vertices."
        : "The tree edges form a shortest path tree: a spanning tree of the settled vertices. It is generally not the same as a minimum spanning tree.",
    });
    rec.last(end.step);
    return { steps: rec.steps, result: end.result };
  }

  function traceDijkstra(graph, start, goal = null, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    checkNode(graph, start, "start");
    return bestFirst(graph, start, checkGoal(graph, goal), ids, null);
  }

  function traceAStar(graph, start, goal, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    checkNode(graph, start, "start");
    checkNode(graph, goal, "goal");
    if (graph.nodes.some((v) => !Number.isFinite(v.r) || !Number.isFinite(v.c))) {
      fail("A* needs a grid graph: every vertex must have r and c");
    }
    const manhattan = (a, b) => Math.abs(graph.nodes[a].r - graph.nodes[b].r) + Math.abs(graph.nodes[a].c - graph.nodes[b].c);
    // Cheapest cost per unit of Manhattan distance. On a grid this is the minimum edge weight.
    let scale = Infinity;
    for (const e of graph.edges) {
      const d = manhattan(e.u, e.v);
      if (d > 0) scale = Math.min(scale, e.w / d);
    }
    if (scale === Infinity) scale = 0;
    return bestFirst(graph, start, goal, ids, (v) => manhattan(v, goal) * scale);
  }

  /* ------------------------------------------------------------------ */
  /* Spanning tree builders                                              */
  /* ------------------------------------------------------------------ */

  function treeResult(graph, tree) {
    return { tree: tree.slice(), weight: sumWeights(graph, tree) };
  }

  function finishedText(graph, algorithm, tree) {
    const n = graph.nodes.length;
    const weight = isWeighted(graph) ? " Total weight " + sumWeights(graph, tree) + "." : "";
    if (tree.length === n - 1) {
      return "Finished. " + algorithm + " built a spanning tree: all " + plural(n, "vertex", "vertices")
        + " joined by " + plural(tree.length, "edge") + "." + weight;
    }
    return "Finished. The graph is not connected, so no spanning tree exists. " + algorithm + " kept "
      + plural(tree.length, "edge") + " without making a cycle." + weight;
  }

  function traceKruskal(graph) {
    const queue = checkEdges(graph).sort(byWeight(graph));
    const n = graph.nodes.length;
    const sets = unionFind(n);
    const tree = [];
    const rejected = [];
    let next = 0;
    const rec = recorder(graph, queue.length);

    function groups() {
      const map = new Map();
      for (let v = 0; v < n; v++) {
        const r = sets.find(v);
        if (!map.has(r)) map.set(r, []);
        map.get(r).push(v);
      }
      return map;
    }
    function badges() {
      const out = {};
      let k = 0;
      for (const members of groups().values()) {
        k++;
        for (const v of members) out[v] = "s" + k;
      }
      return out;
    }
    function panels() {
      const comps = Array.from(groups().values(), (members, i) => "s" + (i + 1) + ": {" + joinNames(graph, members) + "}");
      return [
        ["Edges still to check (lightest first)", queue.slice(next).map((e) => edgeName(graph, e) + " (" + graph.edges[e].w + ")")],
        ["Components (" + comps.length + ")", comps],
        ["Tree weight", [String(sumWeights(graph, tree)) + " from " + plural(tree.length, "edge") + " of " + (n - 1) + " needed"]],
      ];
    }
    function picture(current) {
      const nodes = {};
      const edges = {};
      for (const e of rejected) edges[e] = "rejected";
      for (const e of tree) {
        edges[e] = "tree";
        nodes[graph.edges[e].u] = "visited";
        nodes[graph.edges[e].v] = "visited";
      }
      if (current !== null) {
        edges[current] = "current";
        nodes[graph.edges[current].u] = "current";
        nodes[graph.edges[current].v] = "current";
      }
      return { nodes, edges };
    }
    function prediction() {
      if (next >= queue.length || tree.length >= n - 1) return null;
      const w = graph.edges[queue[next]].w;
      return ask("edge", "Which edge does Kruskal check next?", queue.slice(next).filter((e) => graph.edges[e].w === w));
    }

    const initial = picture(null);
    rec.first(makeStep(
      "Every vertex starts as its own component (" + plural(n, "set") + "). The " + plural(queue.length, "edge") + " are sorted from lightest to heaviest.",
      "Kruskal's algorithm looks at edges in order of weight and keeps an edge only if it does not close a cycle.",
      initial.nodes, initial.edges, badges(), panels(), prediction()));

    while (next < queue.length && tree.length < n - 1) {
      const id = queue[next++];
      const { u, v, w } = graph.edges[id];
      const joined = sets.union(u, v);
      (joined ? tree : rejected).push(id);
      rec.middle(() => {
        const p = picture(id);
        const lead = "Check " + edgeName(graph, id) + " (weight " + w + "). ";
        const text = joined
          ? lead + "Its ends are in different components, so accept it and merge the two sets."
          : lead + name(graph, u) + " and " + name(graph, v) + " are already connected, so reject it: it would close a cycle.";
        const why = joined
          ? "Cut property: the lightest edge leaving a component belongs to some minimum spanning tree. Each accepted edge reduces the number of components by one."
          : "A tree has no cycles. A disjoint-set (union-find) structure answers whether two vertices are already in the same component.";
        return makeStep(text, why, p.nodes, p.edges, badges(), panels(), prediction());
      });
    }

    const final = picture(null);
    for (let v = 0; v < n; v++) final.nodes[v] = "visited";
    rec.last(makeStep(
      finishedText(graph, "Kruskal", tree),
      tree.length === n - 1
        ? "A spanning tree has exactly |V| - 1 edges, so Kruskal can stop as soon as it has that many. The result has the minimum possible total weight."
        : "Without connectivity Kruskal produces a minimum spanning forest: one minimum spanning tree per component.",
      final.nodes, final.edges, badges(), panels()));
    return { steps: rec.steps, result: treeResult(graph, tree) };
  }

  function tracePrim(graph, start = 0) {
    const ids = checkEdges(graph);
    checkNode(graph, start, "start");
    const n = graph.nodes.length;
    const adj = adjacency(graph, ids);
    const inside = new Array(n).fill(false);
    const members = [start];
    const tree = [];
    const cut = new Set();
    const rejected = new Set();
    const rec = recorder(graph, n);

    function grow(v) {
      inside[v] = true;
      for (const a of adj[v]) {
        if (!inside[a.v]) cut.add(a.e);
        else if (cut.delete(a.e)) rejected.add(a.e); // both ends are now inside
      }
    }
    const sortedCut = () => Array.from(cut).sort(byWeight(graph));
    function panels() {
      return [
        ["Edges leaving the tree (lightest first)", sortedCut().map((e) => edgeName(graph, e) + " (" + graph.edges[e].w + ")")],
        ["Vertices in the tree (" + members.length + ")", nameList(graph, members)],
        ["Tree weight", [String(sumWeights(graph, tree))]],
      ];
    }
    function picture(currentNode, currentEdge) {
      const nodes = {};
      const edges = {};
      for (const e of rejected) edges[e] = "rejected";
      for (const e of cut) {
        edges[e] = "candidate";
        const { u, v } = graph.edges[e];
        nodes[inside[u] ? v : u] = "frontier";
      }
      for (const v of members) nodes[v] = "visited";
      for (const e of tree) edges[e] = "tree";
      if (currentNode !== null) nodes[currentNode] = "current";
      if (currentEdge !== null) edges[currentEdge] = "current";
      return { nodes, edges };
    }
    function prediction() {
      if (!cut.size) return null;
      const list = sortedCut();
      const w = graph.edges[list[0]].w;
      return ask("edge", "Which edge does Prim add next?", list.filter((e) => graph.edges[e].w === w));
    }

    grow(start);
    const initial = picture(start, null);
    rec.first(makeStep(
      "The tree starts with the single vertex " + name(graph, start) + ". " + plural(cut.size, "edge") + " leave it.",
      "Prim's algorithm grows one tree. At each step it adds the lightest edge that joins a tree vertex to a vertex outside.",
      initial.nodes, initial.edges, {}, panels(), prediction()));

    while (cut.size) {
      const id = sortedCut()[0];
      const { u, v, w } = graph.edges[id];
      const from = inside[u] ? u : v;
      const to = from === u ? v : u;
      cut.delete(id);
      tree.push(id);
      members.push(to);
      grow(to);
      rec.middle(() => {
        const p = picture(to, id);
        return makeStep(
          "Add " + edgeName(graph, id) + " (weight " + w + "), the lightest edge leaving the tree. It brings in " + name(graph, to) + " from " + name(graph, from) + ".",
          "Cut property: split the vertices into inside the tree and outside. A lightest edge crossing that cut belongs to some minimum spanning tree. Edges with both ends inside would close a cycle.",
          p.nodes, p.edges, {}, panels(), prediction());
      });
    }

    const final = picture(null, null);
    rec.last(makeStep(
      tree.length === n - 1
        ? finishedText(graph, "Prim", tree)
        : "Finished. Prim spanned the " + plural(members.length, "vertex", "vertices") + " connected to " + name(graph, start)
          + " with " + plural(tree.length, "edge") + ". The other vertices cannot be reached, so the graph has no spanning tree.",
      "Prim and Kruskal choose edges in a different order but reach the same minimum total weight. If all weights are distinct, the minimum spanning tree is unique.",
      final.nodes, final.edges, {}, panels()));
    return { steps: rec.steps, result: treeResult(graph, tree) };
  }

  function traceCarve(graph, seed = 1) {
    const ids = checkEdges(graph);
    const random = rng(seed);
    const n = graph.nodes.length;
    const adj = adjacency(graph, ids);
    const visited = new Array(n).fill(false);
    const stack = [0];
    const tree = [];
    let count = 1;
    visited[0] = true;
    const rec = recorder(graph, 2 * n);
    const unvisited = (u) => adj[u].filter((a) => !visited[a.v]);

    function panels() {
      return [
        ["Stack (top first)", nameList(graph, stack.slice().reverse())],
        ["Progress", [count + " of " + plural(n, "vertex", "vertices") + " visited", plural(tree.length, "passage") + " carved"]],
      ];
    }
    function picture(current, currentEdge) {
      const nodes = {};
      const edges = {};
      for (let v = 0; v < n; v++) if (visited[v]) nodes[v] = "visited";
      for (const v of stack) nodes[v] = "frontier";
      for (const e of tree) edges[e] = "tree";
      if (current !== null) nodes[current] = "current";
      if (currentEdge !== null) edges[currentEdge] = "current";
      return { nodes, edges };
    }
    function prediction() {
      const top = stack[stack.length - 1];
      const choices = unvisited(top);
      if (choices.length) {
        return ask("node", "Which vertex could be carved into next from " + name(graph, top) + "?", choices.map((a) => a.v));
      }
      if (stack.length > 1) {
        return ask("node", name(graph, top) + " is a dead end. Which vertex does the carver go back to?", [stack[stack.length - 2]]);
      }
      return null;
    }

    const initial = picture(0, null);
    rec.first(makeStep(
      "Start at " + name(graph, 0) + " with every wall closed.",
      "Randomized depth-first search carves a maze: walk to a random unvisited neighbour, and back up when there is none.",
      initial.nodes, initial.edges, {}, panels(), prediction()));

    while (stack.length) {
      const u = stack[stack.length - 1];
      const choices = unvisited(u);
      if (choices.length) {
        const { v, e } = pickFrom(choices, random);
        visited[v] = true;
        count++;
        tree.push(e);
        stack.push(v);
        rec.middle(() => {
          const p = picture(v, e);
          return makeStep(
            "From " + name(graph, u) + " pick the random unvisited neighbour " + name(graph, v) + " and carve " + edgeName(graph, e) + ".",
            "Each passage joins a visited vertex to a new one, so no cycle can ever form.",
            p.nodes, p.edges, {}, panels(), prediction());
        });
      } else {
        stack.pop();
        if (!stack.length) break;
        const back = stack[stack.length - 1];
        rec.middle(() => {
          const p = picture(back, null);
          return makeStep(
            name(graph, u) + " has no unvisited neighbour. Backtrack to " + name(graph, back) + ".",
            "Backtracking ensures that every vertex reachable from the start is eventually visited.",
            p.nodes, p.edges, {}, panels(), prediction());
        });
      }
    }

    const final = picture(null, null);
    rec.last(makeStep(
      finishedText(graph, "Randomized DFS", tree),
      "A perfect maze is a spanning tree: exactly one path joins any two cells. This method favours long winding corridors, so not every spanning tree is equally likely.",
      final.nodes, final.edges, {}, panels()));
    return { steps: rec.steps, result: treeResult(graph, tree) };
  }

  /**
   * Wilson's algorithm. `emit(kind, build)` is told about every walk event; the
   * random choices do not depend on it, so a run can be replayed exactly.
   */
  function runWilson(graph, adj, seed, emit) {
    const n = graph.nodes.length;
    const random = rng(seed);
    const inTree = new Array(n).fill(false);
    const position = new Array(n).fill(-1); // index in the current walk
    const tree = [];
    const rootId = Math.floor(random() * n);
    inTree[rootId] = true;
    let treeSize = 1;
    let path = [];
    let pathEdges = [];
    let walks = 0;
    let moves = 0;
    // A random walk on a connected graph hits the tree with probability 1; this
    // bound is far beyond what any walk needs and guarantees termination.
    const limit = 20000 + 20 * n * graph.edges.length;

    function panels() {
      return [
        ["Current walk (loops erased)", nameList(graph, path)],
        ["Progress", [treeSize + " of " + plural(n, "vertex", "vertices") + " in the tree",
          plural(walks, "walk") + " started", plural(moves, "random move")]],
      ];
    }
    function picture(erased) {
      const nodes = {};
      const edges = {};
      for (let v = 0; v < n; v++) if (inTree[v]) nodes[v] = "visited";
      for (const e of tree) edges[e] = "tree";
      for (const e of erased || []) edges[e] = "rejected";
      for (const v of path) nodes[v] = "walk";
      for (const e of pathEdges) edges[e] = "walk";
      if (path.length) nodes[path[path.length - 1]] = "current";
      return { nodes, edges };
    }
    function step(text, why, erased) {
      const p = picture(erased);
      return makeStep(text, why, p.nodes, p.edges, { [rootId]: "root" }, panels());
    }
    function commit() {
      for (const v of path) {
        if (!inTree[v]) {
          inTree[v] = true;
          treeSize++;
        }
        position[v] = -1;
      }
      for (const e of pathEdges) tree.push(e);
    }

    emit("first", () => step(
      "Pick the random vertex " + name(graph, rootId) + " as the root. It is the whole tree for now.",
      "Wilson's algorithm picks a spanning tree uniformly at random: every spanning tree of the graph is equally likely."));

    let capped = false;
    for (let s = 0; s < n && !capped; s++) {
      if (inTree[s]) continue;
      walks++;
      path = [s];
      pathEdges = [];
      position[s] = 0;
      emit("start", () => step(
        "Start a random walk at " + name(graph, s) + ", which is not in the tree yet.",
        "The walk wanders until it hits the tree. Which unused vertex starts it does not change the odds of any final tree."));
      let u = s;
      while (!inTree[u]) {
        if (moves >= limit) {
          capped = true;
          break;
        }
        moves++;
        const { v, e } = pickFrom(adj[u], random);
        if (inTree[v]) {
          path.push(v);
          pathEdges.push(e);
          const added = path.length - 1;
          const shown = path.slice();
          commit();
          path = [];
          pathEdges = [];
          emit("commit", () => step(
            "The walk reached the tree at " + name(graph, v) + ". Add its loop-free path " + pathText(graph, shown)
              + " (" + plural(added, "new edge") + ").",
            "Joining a simple path to the tree at exactly one end adds as many vertices as edges, so the result is still a tree."));
        } else if (position[v] >= 0) {
          const keep = position[v];
          const erased = pathEdges.slice(keep).concat(e);
          const dropped = path.slice(keep + 1);
          for (const x of dropped) position[x] = -1;
          path.length = keep + 1;
          pathEdges.length = keep;
          emit("move", () => step(
            "The walk moved from " + name(graph, u) + " back to " + name(graph, v) + ", closing a loop. Erase the loop ("
              + plural(erased.length, "edge") + ").",
            "Loop erasure keeps the walk a simple path. Erasing loops in the order they appear is what makes the final tree uniformly random.",
            erased));
        } else {
          position[v] = path.length;
          path.push(v);
          pathEdges.push(e);
          emit("move", () => step(
            "The walk steps at random from " + name(graph, u) + " to " + name(graph, v) + ".",
            "Each neighbour is chosen with equal probability, ignoring where the walk has been."));
        }
        u = v;
      }
    }

    if (capped) {
      // Practically unreachable safety net: finish the forest deterministically.
      path = [];
      pathEdges = [];
      let grew = true;
      while (grew) {
        grew = false;
        for (const e of graph.edges) {
          if (inTree[e.u] !== inTree[e.v]) {
            inTree[e.u] = inTree[e.v] = true;
            treeSize++;
            tree.push(e.id);
            grew = true;
          }
        }
      }
    }

    emit("last", () => step(
      finishedText(graph, "Wilson's algorithm", tree) + " It took " + plural(moves, "random move") + "."
        + (capped ? " The walk limit was reached, so the last vertices were attached directly." : ""),
      "Loop-erased random walks give a uniform spanning tree, so as a maze generator it has no bias towards long corridors or short dead ends."));
    return { tree, moves, walks, capped };
  }

  function traceWilson(graph, seed = 1) {
    const ids = checkEdges(graph);
    if (componentCount(graph, ids) > 1) fail("Wilson's algorithm needs a connected graph");
    const adj = adjacency(graph, ids);

    // First run: only count the events, to decide which ones to show.
    const count = { first: 0, start: 0, move: 0, commit: 0, last: 0 };
    runWilson(graph, adj, seed, (kind) => count[kind]++);
    const room = stepBudget(graph) - 2;
    const total = count.start + count.move + count.commit;
    let commitStride = 1;
    let otherStride = 1;
    if (total > room) {
      commitStride = Math.max(1, Math.ceil(count.commit / Math.floor(room * 0.7)));
      const left = room - Math.ceil(count.commit / commitStride);
      otherStride = Math.max(1, Math.ceil((count.start + count.move) / left));
    }

    const steps = [];
    let commits = 0;
    let others = 0;
    const run = runWilson(graph, adj, seed, (kind, build) => {
      let keep = true;
      if (kind === "commit") keep = commits++ % commitStride === 0;
      else if (kind === "start" || kind === "move") keep = others++ % otherStride === 0;
      if (keep) steps.push(build());
    });
    if (total > room) steps[0].text += " This is a long run, so only some of the walk's moves are shown.";
    const result = treeResult(graph, run.tree);
    return { steps, result };
  }

  /* ------------------------------------------------------------------ */
  /* Two-colouring                                                       */
  /* ------------------------------------------------------------------ */

  function traceColoring(graph, edgeIds) {
    const ids = checkEdges(graph, edgeIds);
    const n = graph.nodes.length;
    const adj = adjacency(graph, ids);
    const colors = new Array(n).fill(-1);
    const via = new Array(n).fill(null);
    const tree = [];
    const order = [];
    let queue = [];
    let conflict = null;
    const rec = recorder(graph, 2 * n);
    const group = (v) => "group " + (colors[v] + 1);

    function badges() {
      const out = {};
      for (let v = 0; v < n; v++) if (colors[v] >= 0) out[v] = String(colors[v] + 1);
      return out;
    }
    function panels() {
      const side = (k) => nameList(graph, graph.nodes.map((v) => v.id).filter((v) => colors[v] === k));
      return [["Queue (front first)", nameList(graph, queue)], ["Group 1", side(0)], ["Group 2", side(1)]];
    }
    function picture(current) {
      const nodes = {};
      const edges = {};
      for (let v = 0; v < n; v++) if (colors[v] >= 0) nodes[v] = colors[v] === 0 ? "a" : "b";
      for (const e of tree) edges[e] = "tree";
      if (current !== null) nodes[current] = "current";
      return { nodes, edges };
    }
    const nextPick = () => (queue.length ? ask("node", "Which vertex is taken from the queue next?", [queue[0]]) : null);

    const initial = picture(null);
    rec.first(makeStep(
      "No vertex is coloured yet. The aim is to split the vertices into two groups so that every edge joins different groups.",
      "A graph is bipartite exactly when its vertices can be coloured with two colours so that no edge joins equal colours, which is the same as having no cycle of odd length.",
      initial.nodes, initial.edges, {}, panels()));

    for (let s = 0; s < n && conflict === null; s++) {
      if (colors[s] >= 0) continue;
      colors[s] = 0;
      queue = [s];
      rec.middle(() => {
        const p = picture(null);
        return makeStep(
          "Put " + name(graph, s) + " in group 1 and add it to the queue. It starts " + (order.length ? "a new connected component." : "the search."),
          "Each connected component can be coloured independently; the first colour in it is a free choice.",
          p.nodes, p.edges, badges(), panels(), nextPick());
      });
      while (queue.length && conflict === null) {
        const u = queue.shift();
        order.push(u);
        const added = [];
        for (const { v, e } of adj[u]) {
          if (colors[v] < 0) {
            colors[v] = 1 - colors[u];
            via[v] = e;
            tree.push(e);
            queue.push(v);
            added.push(v);
          } else if (colors[v] === colors[u]) {
            conflict = e;
            break;
          }
        }
        rec.middle(() => {
          const p = picture(u);
          let text = "Take " + name(graph, u) + " (" + group(u) + ") from the queue. ";
          if (added.length) text += "Its uncoloured neighbours " + joinNames(graph, added) + " go in group " + (2 - colors[u]) + ". ";
          if (conflict !== null) {
            p.edges[conflict] = "current";
            text += "But edge " + edgeName(graph, conflict) + " joins two vertices of " + group(u) + ": a conflict.";
          } else if (!added.length) text += "All its neighbours already have the other colour.";
          return makeStep(text,
            conflict !== null
              ? "The colours were forced by the first choice, so no other 2-colouring could avoid this conflict."
              : "A neighbour of a vertex must take the other colour, so each colour is forced. Colours alternate with the BFS layers.",
            p.nodes, p.edges, badges(), panels(), conflict === null ? nextPick() : null);
        });
      }
    }

    const final = picture(null);
    let oddCycle = null;
    let text;
    let why;
    if (conflict !== null) {
      oddCycle = cycleThrough(graph, via, conflict);
      const onCycle = [];
      for (const e of oddCycle) {
        final.edges[e] = "path";
        final.nodes[graph.edges[e].u] = "path";
        final.nodes[graph.edges[e].v] = "path";
        onCycle.push(edgeName(graph, e));
      }
      text = "Finished: not bipartite. The highlighted odd cycle has " + oddCycle.length + " edges"
        + (onCycle.length <= 11 ? " (" + onCycle.join(", ") + ")" : "") + ".";
      why = "Going round a cycle the colour flips at every edge, so an odd number of flips cannot return to the starting colour. One odd cycle proves the graph is not bipartite.";
    } else {
      text = "Finished: bipartite. Every edge joins group 1 to group 2.";
      why = "Trees and grid graphs are always bipartite: a tree has no cycles, and every cycle in a grid has even length.";
    }
    rec.last(makeStep(text, why, final.nodes, final.edges, badges(), panels()));
    return { steps: rec.steps, result: { ok: conflict === null, colors: colors.slice(), oddCycle, order, tree } };
  }

  /* ------------------------------------------------------------------ */

  const api = {
    rng, name, edgeName,
    gridGraph, sampleGraph, mazeGraph, fromMaze,
    degrees, components, findCycle, isSpanningTree, spanningTreeFrom, isBipartite,
    laplacian, countSpanningTrees, totalWeight, mstWeight,
    traceBFS, traceDFS, traceKruskal, tracePrim, traceDijkstra, traceAStar,
    traceCarve, traceWilson, traceColoring,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LearnEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
