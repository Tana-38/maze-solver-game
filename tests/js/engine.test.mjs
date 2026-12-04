import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const E = require("../../web/static/js/learn/engine.js");

const SAMPLE_NAMES = ["town", "square", "odd", "split"];
const SIZES = [[1, 1], [1, 2], [2, 1], [1, 7], [7, 1], [2, 2], [2, 3], [3, 3], [4, 5], [5, 5], [8, 8]];
const SEEDS = Array.from({ length: 25 }, (_, i) => i * 37 + 1);
const NODE_STATES = new Set(["frontier", "current", "visited", "path", "a", "b", "walk"]);
const EDGE_STATES = new Set(["candidate", "current", "tree", "rejected", "path", "walk"]);

const allIds = (g) => g.edges.map((e) => e.id);
const sortNum = (a) => [...a].sort((x, y) => x - y);
const withState = (map, state) => Object.keys(map).filter((k) => map[k] === state).map(Number);

function makeGraph(n, pairs) {
  return {
    nodes: Array.from({ length: n }, (_, id) => ({ id, x: id, y: 0 })),
    edges: pairs.map(([u, v, w = 1], id) => ({ id, u, v, w })),
  };
}

/** A random simple graph; connected when `connected` is set. */
function randomGraph(seed, { connected = false, maxNodes = 6, maxWeight = 5, maxEdges = 12 } = {}) {
  const r = E.rng(seed);
  const n = 1 + Math.floor(r() * maxNodes);
  const used = new Set();
  const pairs = [];
  const add = (u, v) => {
    const key = Math.min(u, v) + ":" + Math.max(u, v);
    if (u === v || used.has(key)) return;
    used.add(key);
    pairs.push([u, v, 1 + Math.floor(r() * maxWeight)]);
  };
  if (connected) for (let v = 1; v < n; v++) add(Math.floor(r() * v), v);
  const tries = Math.floor(r() * 14);
  for (let i = 0; i < tries && pairs.length < maxEdges; i++) add(Math.floor(r() * n), Math.floor(r() * n));
  return makeGraph(n, pairs);
}

function subsets(ids, size) {
  if (size === 0) return [[]];
  if (ids.length < size) return [];
  const [first, ...rest] = ids;
  return subsets(rest, size - 1).map((s) => [first, ...s]).concat(subsets(rest, size));
}

const bruteTrees = (g) => subsets(allIds(g), g.nodes.length - 1).filter((s) => E.isSpanningTree(g, s).ok);

function floyd(g, ids = allIds(g)) {
  const n = g.nodes.length;
  const d = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)));
  for (const id of ids) {
    const { u, v, w } = g.edges[id];
    d[u][v] = d[v][u] = Math.min(d[u][v], w);
  }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
  return d;
}

/** The path must be a real walk from start to goal over allowed edges; returns its weight. */
function pathWeight(g, path, start, goal, ids = allIds(g)) {
  assert.equal(path[0], start);
  assert.equal(path.at(-1), goal);
  assert.equal(new Set(path).size, path.length, "path repeats a vertex");
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const e = g.edges.find((x) => ids.includes(x.id) && ((x.u === path[i - 1] && x.v === path[i]) || (x.v === path[i - 1] && x.u === path[i])));
    assert.ok(e, "path uses a missing edge");
    total += e.w;
  }
  return total;
}

function assertCycle(g, cycle, allowed = allIds(g)) {
  assert.ok(cycle.length >= 3);
  assert.equal(new Set(cycle).size, cycle.length);
  for (const id of cycle) assert.ok(allowed.includes(id));
  const touched = E.degrees(g, cycle).filter((d) => d > 0);
  assert.equal(touched.length, cycle.length);
  assert.ok(touched.every((d) => d === 2));
  // consecutive edges share a vertex
  cycle.forEach((id, i) => {
    const a = g.edges[id];
    const b = g.edges[cycle[(i + 1) % cycle.length]];
    assert.ok([a.u, a.v].some((x) => x === b.u || x === b.v), "cycle is not in order");
  });
}

function checkTrace(g, trace, { predicts = true } = {}) {
  const { steps } = trace;
  assert.ok(steps.length >= 2 && steps.length <= 1500, "step count " + steps.length);
  steps.forEach((s, i) => {
    assert.ok(typeof s.text === "string" && s.text.length > 0);
    assert.ok(typeof s.why === "string" && s.why.length > 0);
    assert.ok(!/undefined|NaN|\[object/.test(s.text + s.why + JSON.stringify(s.panels) + JSON.stringify(s.badges)), s.text);
    for (const [k, v] of Object.entries(s.nodes)) assert.ok(g.nodes[k] && NODE_STATES.has(v), "node state " + k + " " + v);
    for (const [k, v] of Object.entries(s.edges)) assert.ok(g.edges[k] && EDGE_STATES.has(v), "edge state " + k + " " + v);
    for (const [k, v] of Object.entries(s.badges)) assert.ok(g.nodes[k] && typeof v === "string");
    for (const p of s.panels) {
      assert.ok(typeof p.title === "string" && Array.isArray(p.items) && p.items.length <= 14);
      assert.ok(p.items.every((x) => typeof x === "string"));
    }
    if (s.predict) {
      assert.ok(predicts);
      const next = steps[i + 1];
      assert.ok(next, "the last step cannot ask for a prediction");
      const { kind, answers, question } = s.predict;
      assert.ok(question.length > 0 && answers.length > 0);
      assert.equal(new Set(answers).size, answers.length);
      const picked = withState(kind === "node" ? next.nodes : next.edges, "current");
      assert.equal(picked.length, 1, "next step should pick exactly one " + kind + ": " + next.text);
      assert.ok(answers.includes(picked[0]), `step ${i}: picked ${picked[0]} not in ${answers} (${next.text})`);
    }
  });
  assert.equal(steps.at(-1).predict, undefined);
}

function deepFreeze(x) {
  if (x && typeof x === "object") {
    Object.values(x).forEach(deepFreeze);
    Object.freeze(x);
  }
  return x;
}

function connectedGraphs() {
  const list = [];
  for (const [r, c] of SIZES) {
    list.push(E.gridGraph(r, c), E.gridGraph(r, c, { weighted: true, seed: r * 100 + c }));
  }
  for (const n of ["town", "square", "odd"]) list.push(E.sampleGraph(n));
  for (let s = 1; s <= 40; s++) list.push(randomGraph(s, { connected: true, maxNodes: 9, maxEdges: 20 }));
  return list;
}

/* ---------------------------------------------------------------- */

test("rng is deterministic and stays in [0, 1)", () => {
  const a = E.rng(5);
  const b = E.rng(5);
  const seen = new Set();
  for (let i = 0; i < 1000; i++) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
    seen.add(x);
  }
  assert.ok(seen.size > 990);
  assert.notEqual(E.rng(1)(), E.rng(2)());
  assert.throws(() => E.rng(NaN), /seed/);
  assert.throws(() => E.rng("x"), /seed/);
});

test("gridGraph has the right shape, ids and weights", () => {
  for (const [r, c] of [...SIZES, [40, 40]]) {
    const g = E.gridGraph(r, c);
    assert.equal(g.nodes.length, r * c);
    assert.equal(g.edges.length, r * (c - 1) + c * (r - 1));
    g.nodes.forEach((n, i) => {
      assert.deepEqual([n.id, n.id, n.x, n.y], [i, n.r * c + n.c, n.c, n.r]);
    });
    assert.ok(g.edges.every((e, i) => e.id === i && e.w === 1));
    const w = E.gridGraph(r, c, { weighted: true, seed: 3 });
    assert.ok(w.edges.every((e) => Number.isInteger(e.w) && e.w >= 1 && e.w <= 9));
    assert.deepEqual(w, E.gridGraph(r, c, { weighted: true, seed: 3 }));
  }
  for (const bad of [[0, 3], [3, 0], [41, 1], [2.5, 2], ["3", 3], [-1, 2]]) {
    assert.throws(() => E.gridGraph(...bad), /LearnEngine/);
  }
});

test("sample graphs have the promised properties and clean drawings", () => {
  const town = E.sampleGraph("town");
  assert.ok(town.nodes.length >= 7 && town.nodes.length <= 9);
  assert.equal(new Set(town.edges.map((e) => e.w)).size, town.edges.length);
  const square = E.sampleGraph("square");
  assert.deepEqual([square.nodes.length, square.edges.length], [4, 5]);
  assert.equal(E.countSpanningTrees(square), 8n);
  assert.equal(E.isBipartite(E.sampleGraph("odd")).ok, false);
  assert.equal(Math.max(...E.components(E.sampleGraph("split"))), 1);
  const side = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  for (const sample of SAMPLE_NAMES) {
    const g = E.sampleGraph(sample);
    E.degrees(g); // validates
    for (const a of g.edges) {
      const [p, q] = [g.nodes[a.u], g.nodes[a.v]];
      for (const n of g.nodes) {
        if (n.id === a.u || n.id === a.v) continue;
        const between = (n.x - p.x) * (n.x - q.x) + (n.y - p.y) * (n.y - q.y) <= 0;
        assert.ok(!(side(p, q, n) === 0 && between), sample + ": edge runs through a vertex");
      }
      for (const b of g.edges) {
        if (b.id <= a.id || [b.u, b.v].some((x) => x === a.u || x === a.v)) continue;
        const [s, t] = [g.nodes[b.u], g.nodes[b.v]];
        assert.ok(!(side(p, q, s) * side(p, q, t) < 0 && side(s, t, p) * side(s, t, q) < 0), sample + ": edges cross");
      }
    }
  }
  assert.throws(() => E.sampleGraph("nope"), /unknown sample/);
  assert.throws(() => E.sampleGraph("toString"), /unknown sample/);
});

test("names", () => {
  const g = E.gridGraph(2, 2);
  assert.equal(E.name(g, 3), "(1,1)");
  assert.equal(E.edgeName(g, 0), "(0,0)-(0,1)");
  assert.equal(E.edgeName(E.sampleGraph("square"), 0), "A-B");
  assert.equal(E.name(makeGraph(2, []), 1), "1");
  assert.throws(() => E.name(g, 4), /vertex/);
  assert.throws(() => E.edgeName(g, -1), /edge/);
});

test("mazeGraph gives a perfect maze plus the requested loops", () => {
  for (const [r, c] of SIZES) {
    for (const seed of SEEDS) {
      const { graph, open } = E.mazeGraph(r, c, seed);
      assert.ok(E.isSpanningTree(graph, open).ok);
      assert.deepEqual(sortNum(E.traceCarve(graph, seed).result.tree), open);
      const loops = E.mazeGraph(r, c, seed, 3);
      const extra = Math.min(3, graph.edges.length - (r * c - 1));
      assert.equal(loops.open.length, r * c - 1 + extra);
      assert.equal(new Set(loops.open).size, loops.open.length);
      assert.equal(Math.max(...E.components(graph, loops.open)), 0);
    }
  }
  assert.equal(E.mazeGraph(3, 3, 1, 1000).open.length, 12);
  assert.throws(() => E.mazeGraph(3, 3, 1, -1), /extraEdges/);
});

test("fromMaze reads the server's maze format", () => {
  for (const [r, c] of [...SIZES, [40, 40]]) {
    const { graph, open } = E.mazeGraph(r, c, 9, 2);
    const set = new Set(open);
    const has = (u, v) => graph.edges.some((e) => e.u === u && e.v === v && set.has(e.id));
    const table = (dr, dc) => Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) =>
      i + dr < r && j + dc < c && has(i * c + j, (i + dr) * c + j + dc)));
    const json = { rows: r, cols: c, open_right: table(0, 1), open_down: table(1, 0), start: [0, 0], goal: [r - 1, c - 1] };
    const back = E.fromMaze(deepFreeze(json));
    assert.deepEqual(back.open, open);
    assert.deepEqual(back.graph, graph);
  }
  assert.throws(() => E.fromMaze(null), /maze/);
  assert.throws(() => E.fromMaze({ rows: 2, cols: 2 }), /open_right/);
  assert.throws(() => E.fromMaze({ rows: 1, cols: 1, open_right: [[true]], open_down: [[false]] }), /right edge/);
});

test("basic properties on random graphs", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const g = randomGraph(seed, { maxNodes: 8, maxEdges: 14 });
    const n = g.nodes.length;
    const m = g.edges.length;
    assert.equal(E.degrees(g).reduce((a, b) => a + b, 0), 2 * m);
    const comp = E.components(g);
    const d = floyd(g);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) assert.equal(comp[i] === comp[j], d[i][j] < Infinity);
    const k = Math.max(...comp) + 1;
    const cycle = E.findCycle(g);
    assert.equal(cycle !== null, m - n + k > 0);
    if (cycle) assertCycle(g, cycle);
    const t = E.spanningTreeFrom(g, 0);
    assert.equal(t.tree.length, comp.filter((x) => x === 0).length - 1);
    assert.equal(t.tree.length + t.extra.length, m);
    assert.equal(E.findCycle(g, t.tree), null);
    t.depth.forEach((depth, v) => {
      const hops = floyd({ ...g, edges: g.edges.map((e) => ({ ...e, w: 1 })) })[0][v];
      assert.equal(depth, hops === Infinity ? -1 : hops);
    });
    let bipartite = false;
    for (let mask = 0; mask < 1 << n; mask++) {
      if (g.edges.every((e) => ((mask >> e.u) & 1) !== ((mask >> e.v) & 1))) { bipartite = true; break; }
    }
    const b = E.isBipartite(g);
    assert.equal(b.ok, bipartite);
    if (b.ok) {
      assert.ok(g.edges.every((e) => b.colors[e.u] !== b.colors[e.v]));
      assert.equal(b.oddCycle, null);
    } else {
      assertCycle(g, b.oddCycle);
      assert.equal(b.oddCycle.length % 2, 1);
    }
    assert.ok(b.colors.every((x) => x === 0 || x === 1));
    const L = E.laplacian(g);
    assert.ok(L.every((row, i) => row.reduce((a, x) => a + x, 0) === 0 && row[i] === E.degrees(g)[i]));
  }
});

test("isSpanningTree reports every failure mode", () => {
  const g = E.sampleGraph("square");
  assert.deepEqual(E.isSpanningTree(g, [0, 1, 2]), { ok: true, edges: 3, needed: 3, components: 1, hasCycle: false });
  assert.deepEqual(E.isSpanningTree(g, []), { ok: false, edges: 0, needed: 3, components: 4, hasCycle: false });
  assert.deepEqual(E.isSpanningTree(g, [0, 1, 4]), { ok: false, edges: 3, needed: 3, components: 2, hasCycle: true });
  assert.equal(E.isSpanningTree(g, [0, 1, 2, 3]).hasCycle, true);
  assert.equal(E.isSpanningTree(E.gridGraph(1, 1), []).ok, true);
  assert.throws(() => E.isSpanningTree(g, [0, 0]), /twice/);
  assert.throws(() => E.isSpanningTree(g, [9]), /unknown edge/);
});

test("countSpanningTrees is exact", () => {
  assert.equal(E.countSpanningTrees(E.gridGraph(1, 1)), 1n);
  assert.equal(E.countSpanningTrees(E.gridGraph(1, 40)), 1n);
  assert.equal(E.countSpanningTrees(E.gridGraph(2, 2)), 4n);
  assert.equal(E.countSpanningTrees(E.gridGraph(2, 3)), 15n);
  assert.equal(E.countSpanningTrees(E.gridGraph(3, 3)), 192n);
  assert.equal(E.countSpanningTrees(E.gridGraph(4, 4)), 100352n);
  assert.equal(E.countSpanningTrees(E.gridGraph(5, 5)), 557568000n);
  assert.equal(E.countSpanningTrees(E.gridGraph(6, 6)), 32565539635200n);
  assert.equal(E.countSpanningTrees(E.gridGraph(8, 8)), 126231322912498539682594816n);
  assert.equal(E.countSpanningTrees(E.sampleGraph("split")), 0n);
  for (let n = 2; n <= 10; n++) {
    const pairs = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j]);
    assert.equal(E.countSpanningTrees(makeGraph(n, pairs)), BigInt(n) ** BigInt(n - 2)); // Cayley
  }
  for (let seed = 1; seed <= 300; seed++) {
    const g = randomGraph(seed);
    assert.equal(E.countSpanningTrees(g), BigInt(bruteTrees(g).length), "seed " + seed);
  }
  assert.throws(() => E.countSpanningTrees(E.gridGraph(5, 13)), /64/);
});

test("Kruskal, Prim, mstWeight and brute force agree on tiny graphs", () => {
  for (let seed = 1; seed <= 400; seed++) {
    const g = randomGraph(seed, { connected: true });
    const best = Math.min(...bruteTrees(g).map((s) => E.totalWeight(g, s)));
    assert.equal(E.mstWeight(g), best);
    const k = E.traceKruskal(g);
    assert.ok(E.isSpanningTree(g, k.result.tree).ok);
    assert.equal(k.result.weight, best);
    for (let start = 0; start < g.nodes.length; start++) {
      const p = E.tracePrim(g, start);
      assert.ok(E.isSpanningTree(g, p.result.tree).ok);
      assert.equal(p.result.weight, best);
    }
  }
  assert.throws(() => E.mstWeight(E.sampleGraph("split")), /disconnected/);
});

test("Kruskal traces: steps, predictions and complete answer sets", () => {
  for (const g of [...connectedGraphs(), E.sampleGraph("split")]) {
    const t = E.traceKruskal(g);
    checkTrace(g, t);
    assert.equal(t.result.weight, E.totalWeight(g, t.result.tree));
    assert.equal(E.findCycle(g, t.result.tree), null);
    assert.equal(t.result.tree.length, g.nodes.length - 1 - Math.max(...E.components(g)));
    const considered = new Set();
    t.steps.forEach((s, i) => {
      withState(s.edges, "current").forEach((e) => considered.add(e));
      if (!s.predict) return;
      const left = g.edges.filter((e) => !considered.has(e.id));
      const min = Math.min(...left.map((e) => e.w));
      assert.deepEqual(sortNum(s.predict.answers), left.filter((e) => e.w === min).map((e) => e.id), "step " + i);
    });
  }
});

test("Prim traces: every prediction lists exactly the lightest cut edges", () => {
  for (const g of [...connectedGraphs(), E.sampleGraph("split")]) {
    for (const start of new Set([0, g.nodes.length - 1, g.nodes.length >> 1])) {
      const t = E.tracePrim(g, start);
      checkTrace(g, t);
      const tree = [];
      t.steps.forEach((s, i) => {
        tree.push(...withState(s.edges, "current"));
        const inside = new Set([start, ...tree.flatMap((e) => [g.edges[e].u, g.edges[e].v])]);
        const cut = g.edges.filter((e) => inside.has(e.u) !== inside.has(e.v));
        if (i === t.steps.length - 1) return assert.equal(cut.length, 0);
        if (!cut.length) return assert.equal(s.predict, undefined);
        const min = Math.min(...cut.map((e) => e.w));
        assert.deepEqual(sortNum(s.predict.answers), cut.filter((e) => e.w === min).map((e) => e.id));
      });
      assert.deepEqual(t.result.tree, tree);
      const size = E.components(g).filter((x, _, all) => x === all[start]).length;
      assert.equal(tree.length, size - 1);
    }
  }
});

test("BFS and DFS traces are correct with and without a goal, on grids, mazes and samples", () => {
  const cases = connectedGraphs().map((g) => ({ g, ids: allIds(g) }));
  cases.push({ g: E.sampleGraph("split"), ids: allIds(E.sampleGraph("split")) });
  for (const [r, c] of SIZES) {
    for (const seed of SEEDS.slice(0, 8)) {
      const m = E.mazeGraph(r, c, seed, seed % 3);
      cases.push({ g: m.graph, ids: m.open });
    }
  }
  for (const { g, ids } of cases) {
    const n = g.nodes.length;
    const hops = floyd({ ...g, edges: g.edges.map((e) => ({ ...e, w: 1 })) }, ids);
    for (const [start, goal] of [[0, null], [0, n - 1], [n - 1, 0], [n >> 1, n >> 1], [0, n >> 1]]) {
      for (const [trace, shortest] of [[E.traceBFS, true], [E.traceDFS, false]]) {
        const t = trace(g, start, goal, ids);
        checkTrace(g, t);
        const { order, path, tree, cost } = t.result;
        assert.equal(order[0], start);
        assert.equal(new Set(order).size, order.length);
        assert.equal(E.findCycle(g, tree), null);
        assert.ok(tree.every((e) => ids.includes(e)));
        if (goal === null) {
          assert.equal(path, null);
          assert.equal(cost, null);
          assert.equal(order.length, hops[start].filter((d) => d < Infinity).length);
          assert.equal(tree.length, order.length - 1);
          if (shortest) order.forEach((v, i) => i && assert.ok(hops[start][v] >= hops[start][order[i - 1]]));
        } else if (hops[start][goal] === Infinity) {
          assert.equal(path, null);
          assert.match(t.steps.at(-1).text, /cannot be reached/);
        } else {
          assert.equal(order.at(-1), goal);
          assert.equal(pathWeight(g, path, start, goal, ids), cost);
          if (shortest) assert.equal(path.length - 1, hops[start][goal]);
          assert.deepEqual(sortNum(withState(t.steps.at(-1).nodes, "path")), sortNum(path));
          assert.equal(withState(t.steps.at(-1).edges, "path").length, path.length - 1);
        }
      }
    }
  }
});

test("DFS predictions list all unvisited neighbours, or the backtrack vertex", () => {
  for (const g of connectedGraphs()) {
    const t = E.traceDFS(g, 0);
    const visited = new Set([0]);
    t.steps.forEach((s, i) => {
      withState(s.nodes, "current").forEach((v) => visited.add(v));
      if (!s.predict) return;
      const next = withState(t.steps[i + 1].nodes, "current")[0];
      if (!visited.has(next)) {
        const [top] = withState(s.nodes, "current");
        const open = g.edges.flatMap((e) => (e.u === top ? [e.v] : e.v === top ? [e.u] : [])).filter((v) => !visited.has(v));
        assert.deepEqual(sortNum(s.predict.answers), sortNum(open));
      } else {
        assert.deepEqual(s.predict.answers, [next]);
      }
    });
  }
});

test("Dijkstra matches Floyd-Warshall and A* matches Dijkstra", () => {
  for (const g of [...connectedGraphs(), E.sampleGraph("split")]) {
    const n = g.nodes.length;
    const d = floyd(g);
    const hasGrid = g.nodes.every((v) => Number.isInteger(v.r));
    for (const [start, goal] of [[0, n - 1], [n - 1, 0], [0, n >> 1], [n >> 1, n >> 1]]) {
      const runs = [E.traceDijkstra(g, start, goal)];
      if (hasGrid) runs.push(E.traceAStar(g, start, goal));
      for (const t of runs) {
        checkTrace(g, t);
        if (d[start][goal] === Infinity) {
          assert.equal(t.result.path, null);
          assert.equal(t.result.cost, null);
        } else {
          assert.equal(t.result.cost, d[start][goal]);
          assert.equal(pathWeight(g, t.result.path, start, goal), t.result.cost);
        }
      }
      if (hasGrid) assert.ok(runs[1].result.order.length <= n);
    }
    const full = E.traceDijkstra(g, 0);
    checkTrace(g, full);
    assert.equal(full.result.path, null);
    for (const v of full.result.order) {
      assert.equal(E.totalWeight(g, full.result.tree) >= 0, true);
      assert.equal(Number(full.steps.at(-1).badges[v]), d[0][v]);
    }
    assert.equal(full.result.order.length, d[0].filter((x) => x < Infinity).length);
    // every prediction is exactly the set of open vertices with the smallest distance
    full.steps.forEach((s) => {
      if (!s.predict) return;
      const open = [...withState(s.nodes, "frontier")];
      for (const v of withState(s.nodes, "current")) assert.ok(!s.predict.answers.includes(v));
      const min = Math.min(...open.map((v) => Number(s.badges[v])));
      assert.deepEqual(sortNum(s.predict.answers), sortNum(open.filter((v) => Number(s.badges[v]) === min)));
    });
  }
});

test("A* equals Dijkstra on many weighted grids and mazes", () => {
  for (const seed of SEEDS) {
    for (const [r, c] of [[1, 9], [4, 4], [6, 7], [8, 8]]) {
      const g = E.gridGraph(r, c, { seed, weighted: true });
      const goal = r * c - 1;
      const start = seed % (r * c);
      const a = E.traceAStar(g, start, goal);
      checkTrace(g, a);
      assert.equal(a.result.cost, E.traceDijkstra(g, start, goal).result.cost);
      const m = E.mazeGraph(r, c, seed, 4);
      assert.equal(E.traceAStar(m.graph, 0, goal, m.open).result.cost, E.traceBFS(m.graph, 0, goal, m.open).result.cost);
    }
  }
  assert.throws(() => E.traceAStar(E.sampleGraph("town"), 0, 3), /grid/);
  assert.throws(() => E.traceAStar(E.gridGraph(2, 2), 0), /goal/);
});

test("carving builds spanning trees for every size and seed", () => {
  for (const [r, c] of SIZES) {
    for (const seed of SEEDS) {
      const g = E.gridGraph(r, c);
      const t = E.traceCarve(g, seed);
      checkTrace(g, t);
      assert.ok(E.isSpanningTree(g, t.result.tree).ok);
      assert.equal(t.result.weight, r * c - 1);
      assert.deepEqual(t, E.traceCarve(g, seed));
    }
  }
  checkTrace(E.sampleGraph("split"), E.traceCarve(E.sampleGraph("split"), 1));
});

test("Wilson builds spanning trees, shows only simple walks and stays short", () => {
  for (const [r, c] of SIZES) {
    for (const seed of SEEDS) {
      const g = E.gridGraph(r, c);
      const t = E.traceWilson(g, seed);
      checkTrace(g, t, { predicts: false });
      assert.ok(E.isSpanningTree(g, t.result.tree).ok);
      assert.deepEqual(sortNum(withState(t.steps.at(-1).edges, "tree")), sortNum(t.result.tree));
      for (const s of t.steps) {
        const tree = withState(s.edges, "tree");
        const walk = withState(s.edges, "walk");
        assert.equal(E.findCycle(g, tree.concat(walk)), null);
        if (walk.length) assert.ok(E.degrees(g, walk).every((d) => d <= 2));
      }
    }
  }
  for (const g of [E.gridGraph(40, 40), E.gridGraph(1, 40), E.gridGraph(20, 20), E.sampleGraph("town")]) {
    for (const seed of [1, 2, 3]) {
      const t = E.traceWilson(g, seed);
      checkTrace(g, t, { predicts: false });
      assert.ok(E.isSpanningTree(g, t.result.tree).ok);
      assert.doesNotMatch(t.steps.at(-1).text, /limit was reached/);
    }
  }
  assert.throws(() => E.traceWilson(E.sampleGraph("split"), 1), /connected/);
});

test("Wilson is close to uniform over the 15 spanning trees of the 2x3 grid", () => {
  const g = E.gridGraph(2, 3);
  const counts = new Map();
  const runs = 15000;
  for (let seed = 1; seed <= runs; seed++) {
    const key = sortNum(E.traceWilson(g, seed).result.tree).join(",");
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  assert.equal(counts.size, 15);
  const expected = runs / 15;
  const chi = [...counts.values()].reduce((a, x) => a + (x - expected) ** 2 / expected, 0);
  assert.ok(chi < 36.12, "chi-square with 14 degrees of freedom: " + chi.toFixed(2)); // p = 0.001
});

test("colouring traces agree with isBipartite", () => {
  const graphs = [...connectedGraphs(), ...SAMPLE_NAMES.map(E.sampleGraph)];
  for (let s = 1; s <= 200; s++) graphs.push(randomGraph(s, { maxNodes: 8 }));
  for (const g of graphs) {
    const t = E.traceColoring(g);
    checkTrace(g, t);
    const b = E.isBipartite(g);
    assert.equal(t.result.ok, b.ok);
    assert.deepEqual(t.result.oddCycle, b.oddCycle);
    if (b.ok) assert.deepEqual(t.result.colors, b.colors);
    else {
      assert.match(t.steps.at(-1).text, /not bipartite/);
      assert.deepEqual(sortNum(withState(t.steps.at(-1).edges, "path")), sortNum(b.oddCycle));
    }
  }
  const m = E.mazeGraph(5, 5, 4, 5);
  assert.equal(E.traceColoring(m.graph, m.open).result.ok, true);
});

test("very large graphs give bounded traces with the same results", () => {
  const g = E.gridGraph(40, 40, { weighted: true, seed: 8 });
  const goal = 1599;
  const traces = [E.traceBFS(g, 0, goal), E.traceDFS(g, 0), E.traceKruskal(g), E.tracePrim(g),
    E.traceDijkstra(g, 0, goal), E.traceAStar(g, 0, goal), E.traceCarve(g, 2), E.traceColoring(g)];
  for (const t of traces) {
    checkTrace(g, t, { predicts: false });
    assert.match(t.steps[0].text, /large/);
  }
  assert.equal(traces[2].result.weight, E.mstWeight(g));
  assert.equal(traces[3].result.weight, E.mstWeight(g));
  assert.equal(traces[4].result.cost, traces[5].result.cost);
});

test("nothing mutates its input", () => {
  const g = deepFreeze(E.gridGraph(4, 4, { weighted: true, seed: 2 }));
  const ids = deepFreeze([5, 3, 0, 1, 2, 8, 9]);
  E.degrees(g, ids); E.components(g, ids); E.findCycle(g, ids); E.isSpanningTree(g, ids);
  E.spanningTreeFrom(g, 3, ids); E.isBipartite(g, ids); E.laplacian(g, ids); E.countSpanningTrees(g, ids);
  E.totalWeight(g, ids); E.mstWeight(g); E.traceBFS(g, 0, 15, ids); E.traceDFS(g, 0, 15, ids);
  E.traceKruskal(g); E.tracePrim(g, 4); E.traceDijkstra(g, 0, 15); E.traceAStar(g, 0, 15);
  E.traceCarve(g, 1); E.traceWilson(g, 1); E.traceColoring(g, ids);
});

test("invalid input throws a clear error", () => {
  const bad = [
    null, {}, { nodes: [], edges: [] }, { nodes: [{ id: 1 }], edges: [] },
    makeGraph(2, [[0, 0]]), makeGraph(2, [[0, 2]]), makeGraph(2, [[0, 1], [1, 0]]),
    makeGraph(2, [[0, 1, 0]]), makeGraph(2, [[0, 1, 1.5]]), makeGraph(2, [[0, 1, -2]]),
  ];
  const calls = [E.degrees, E.components, E.findCycle, E.isBipartite, E.laplacian, E.countSpanningTrees,
    E.mstWeight, E.traceKruskal, E.tracePrim, E.traceColoring, (g) => E.traceBFS(g, 0),
    (g) => E.traceDFS(g, 0), (g) => E.traceDijkstra(g, 0), (g) => E.traceWilson(g, 1), (g) => E.traceCarve(g, 1)];
  for (const g of bad) for (const f of calls) assert.throws(() => f(g), /^Error: LearnEngine: /);
  const g = E.gridGraph(2, 2);
  for (const f of [() => E.traceBFS(g, 4), () => E.traceBFS(g, 0, -1), () => E.traceDFS(g),
    () => E.tracePrim(g, 1.5), () => E.traceDijkstra(g, "0"), () => E.spanningTreeFrom(g, 9),
    () => E.degrees(g, 3), () => E.totalWeight(g, [7])]) {
    assert.throws(f, /^Error: LearnEngine: /);
  }
});
