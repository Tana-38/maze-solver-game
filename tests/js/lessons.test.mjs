// Run with: node --test tests/js/lessons.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const E = require("../../web/static/js/learn/engine.js");
const LESSONS = require("../../web/static/js/learn/lessons.js");

const IDS = [
  "graphs", "connectivity", "spanning-trees", "bfs-dfs", "kruskal", "prim",
  "dijkstra", "counting", "wilson", "bipartite", "future",
];
const LAB_TYPES = {
  graphs: "explore", connectivity: "explore", "spanning-trees": "build", "bfs-dfs": "trace",
  kruskal: "trace", prim: "trace", dijkstra: "trace", counting: "explore",
  wilson: "trace", bipartite: "trace", future: "build",
};
const NODE_STATES = new Set(["frontier", "current", "visited", "path", "a", "b", "walk"]);
const EDGE_STATES = new Set(["candidate", "current", "tree", "rejected", "path", "walk"]);
const TAGS = new Set(["p", "ul", "li", "strong", "em", "code"]);
const SEEDS = [0, 1, 2, 3, 7, 42, 1234, 99999, 2147483646, 4294967295, -5, 3.7, NaN, undefined];

const text = (value, where) => {
  assert.equal(typeof value, "string", where);
  assert.ok(value.trim().length > 0, `${where} is empty`);
};
const isIndex = (value, length) => Number.isInteger(value) && value >= 0 && value < length;
const lesson = (id) => LESSONS.find((l) => l.id === id);

function checkGraph(graph, where) {
  assert.ok(graph && Array.isArray(graph.nodes) && Array.isArray(graph.edges), `${where}: graph`);
  assert.ok(graph.nodes.length >= 1 && graph.nodes.length <= 64, `${where}: node count`);
  graph.nodes.forEach((n, i) => {
    assert.equal(n.id, i, `${where}: node id`);
    assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), `${where}: node position`);
    if (n.r !== undefined) assert.ok(n.r < 8 && n.c < 8, `${where}: grid larger than 8 x 8`);
  });
  const seen = new Set();
  graph.edges.forEach((e, i) => {
    assert.equal(e.id, i, `${where}: edge id`);
    assert.ok(isIndex(e.u, graph.nodes.length) && isIndex(e.v, graph.nodes.length), `${where}: edge ends`);
    assert.notEqual(e.u, e.v, `${where}: self loop`);
    assert.ok(Number.isInteger(e.w) && e.w >= 1, `${where}: weight`);
    const key = `${Math.min(e.u, e.v)}-${Math.max(e.u, e.v)}`;
    assert.ok(!seen.has(key), `${where}: duplicate edge ${key}`);
    seen.add(key);
  });
}

function checkEdgeList(list, graph, where) {
  assert.ok(Array.isArray(list), `${where}: not an array`);
  assert.equal(new Set(list).size, list.length, `${where}: repeated edge id`);
  list.forEach((id) => assert.ok(isIndex(id, graph.edges.length), `${where}: edge id ${id}`));
}

function checkTrace(trace, graph, open, where) {
  assert.ok(trace && Array.isArray(trace.steps) && trace.result, `${where}: trace shape`);
  assert.ok(trace.steps.length >= 2 && trace.steps.length <= 1600, `${where}: ${trace.steps.length} steps`);
  const passages = new Set(open ?? graph.edges.map((e) => e.id));
  trace.steps.forEach((step, i) => {
    const at = `${where} step ${i}`;
    text(step.text, `${at}: text`);
    text(step.why, `${at}: why`);
    for (const [id, state] of Object.entries(step.nodes)) {
      assert.ok(isIndex(Number(id), graph.nodes.length), `${at}: node ${id}`);
      assert.ok(NODE_STATES.has(state), `${at}: node state ${state}`);
    }
    for (const [id, state] of Object.entries(step.edges)) {
      assert.ok(isIndex(Number(id), graph.edges.length), `${at}: edge ${id}`);
      assert.ok(EDGE_STATES.has(state), `${at}: edge state ${state}`);
      assert.ok(passages.has(Number(id)), `${at}: marks wall ${id}`);
    }
    for (const [id, badge] of Object.entries(step.badges)) {
      assert.ok(isIndex(Number(id), graph.nodes.length), `${at}: badge node ${id}`);
      assert.equal(typeof badge, "string", `${at}: badge`);
    }
    assert.ok(Array.isArray(step.panels), `${at}: panels`);
    step.panels.forEach((panel) => {
      text(panel.title, `${at}: panel title`);
      assert.ok(Array.isArray(panel.items) && panel.items.length <= 15, `${at}: panel items`);
      panel.items.forEach((item) => assert.equal(typeof item, "string", `${at}: panel item`));
    });
    if (step.predict) {
      const { kind, question, answers } = step.predict;
      assert.ok(kind === "node" || kind === "edge", `${at}: predict kind`);
      text(question, `${at}: predict question`);
      assert.ok(answers.length >= 1, `${at}: predict has no answer`);
      const size = kind === "node" ? graph.nodes.length : graph.edges.length;
      answers.forEach((id) => assert.ok(isIndex(id, size), `${at}: predict answer ${id}`));
      assert.ok(i < trace.steps.length - 1, `${at}: predict on the last step`);
    }
  });
}

test("eleven lessons in the contract order", () => {
  assert.deepEqual(LESSONS.map((l) => l.id), IDS);
  LESSONS.forEach((l, i) => assert.equal(l.number, i + 1));
});

test("lesson text fields and sections", () => {
  for (const l of LESSONS) {
    text(l.title, `${l.id}: title`);
    text(l.short, `${l.id}: short`);
    assert.ok(l.short.length <= 40, `${l.id}: short is ${l.short.length} characters`);
    assert.ok(["Start", "Core", "Advanced"].includes(l.level), `${l.id}: level`);
    assert.ok(Number.isInteger(l.minutes) && l.minutes > 0, `${l.id}: minutes`);
    assert.ok(l.learn.length >= 3 && l.learn.length <= 5, `${l.id}: learn`);
    l.learn.forEach((item) => text(item, `${l.id}: learn item`));
    text(l.see, `${l.id}: see`);
    text(l.maze, `${l.id}: maze`);
    assert.ok(l.sections.length >= 2 && l.sections.length <= 4, `${l.id}: sections`);
    for (const section of l.sections) {
      text(section.heading, `${l.id}: heading`);
      text(section.body, `${l.id}: body`);
      const stack = [];
      for (const [, tag] of section.body.matchAll(/<([^>]*)>/g)) {
        const closing = tag.startsWith("/");
        const name = closing ? tag.slice(1) : tag;
        assert.ok(TAGS.has(name), `${l.id}: tag <${tag}>`);
        if (closing) assert.equal(stack.pop(), name, `${l.id}: unbalanced </${name}>`);
        else stack.push(name);
      }
      assert.deepEqual(stack, [], `${l.id}: unclosed tags in ${section.heading}`);
      assert.ok(!/[<>]/.test(section.body.replace(/<\/?[a-z]+>/g, "")), `${l.id}: stray angle bracket`);
    }
  }
});

test("quizzes are well formed and answer positions vary", () => {
  const positions = new Set();
  for (const l of LESSONS) {
    assert.ok(l.quiz.length >= 3 && l.quiz.length <= 5, `${l.id}: quiz length`);
    for (const item of l.quiz) {
      text(item.q, `${l.id}: question`);
      text(item.why, `${l.id}: why`);
      assert.ok(item.options.length >= 3 && item.options.length <= 4, `${l.id}: options`);
      assert.equal(new Set(item.options).size, item.options.length, `${l.id}: repeated option`);
      assert.ok(isIndex(item.answer, item.options.length), `${l.id}: answer index`);
      positions.add(item.answer);
    }
    assert.ok(new Set(l.quiz.map((item) => item.answer)).size >= 2, `${l.id}: answers all in one place`);
  }
  assert.deepEqual([...positions].sort(), [0, 1, 2, 3]);
});

test("lab types and preset lists", () => {
  for (const l of LESSONS) {
    assert.equal(l.lab.type, LAB_TYPES[l.id], l.id);
    text(l.lab.intro, `${l.id}: intro`);
    assert.ok(l.lab.presets.length >= 1, `${l.id}: presets`);
    assert.equal(new Set(l.lab.presets.map((p) => p.id)).size, l.lab.presets.length, `${l.id}: preset ids`);
    for (const p of l.lab.presets) {
      text(p.label, `${l.id}/${p.id}: label`);
      assert.equal(typeof p.reseed, "boolean");
      assert.equal(typeof p.make, "function");
    }
  }
  assert.equal(lesson("spanning-trees").lab.goal, "spanning");
  assert.equal(lesson("future").lab.goal, "minimum");
});

for (const l of LESSONS) {
  test(`presets of ${l.id} build valid labs for many seeds`, () => {
    for (const p of l.lab.presets) {
      for (const seed of SEEDS) {
        const where = `${l.id}/${p.id} seed ${seed}`;
        const made = p.make(seed);
        checkGraph(made.graph, where);
        if (l.lab.type !== "trace") assert.ok(made.graph.nodes.length <= 25, `${where}: too large to click`);
        if (l.lab.type === "explore") checkEdgeList(made.selected, made.graph, `${where}: selected`);
        if (l.lab.type === "build") {
          const all = made.graph.edges.map((e) => e.id);
          assert.equal(new Set(E.components(made.graph, all)).size, 1, `${where}: build graph is disconnected`);
          const { tree } = E.spanningTreeFrom(made.graph, 0);
          assert.ok(E.isSpanningTree(made.graph, tree).ok, `${where}: no spanning tree`);
          if (l.lab.goal === "minimum") assert.ok(E.mstWeight(made.graph) <= E.totalWeight(made.graph, tree));
        }
        if (l.lab.type === "trace") {
          if (made.open !== undefined) checkEdgeList(made.open, made.graph, `${where}: open`);
          checkTrace(made.trace, made.graph, made.open, where);
        }
      }
      assert.deepEqual(p.make(11), p.make(11), `${l.id}/${p.id}: same seed, same lab`);
    }
  });
}

test("tree-building traces end in a spanning tree; weighted ones in a minimum one", () => {
  for (const id of ["kruskal", "prim", "wilson"]) {
    for (const p of lesson(id).lab.presets) {
      for (const seed of [1, 2, 3, 50]) {
        const { graph, trace } = p.make(seed);
        assert.ok(E.isSpanningTree(graph, trace.result.tree).ok, `${id}/${p.id} seed ${seed}`);
        if (id !== "wilson") assert.equal(E.totalWeight(graph, trace.result.tree), E.mstWeight(graph));
      }
    }
  }
});

test("search presets reach their goal", () => {
  for (const id of ["bfs-dfs", "dijkstra"]) {
    for (const p of lesson(id).lab.presets) {
      for (const seed of [1, 2, 3, 50]) {
        const { trace } = p.make(seed);
        assert.ok(trace.result.path && trace.result.path.length >= 2, `${id}/${p.id} seed ${seed}`);
      }
    }
  }
});

test("A* and Dijkstra agree on the cost of the same graph", () => {
  const presets = Object.fromEntries(lesson("dijkstra").lab.presets.map((p) => [p.id, p]));
  for (const seed of [1, 2, 3, 4, 5, 60, 700]) {
    for (const [a, b] of [["grid", "astar"], ["dijkstra-maze", "astar-maze"]]) {
      const first = presets[a].make(seed);
      const second = presets[b].make(seed);
      assert.deepEqual(first.graph, second.graph);
      assert.equal(first.trace.result.cost, second.trace.result.cost, `${a}/${b} seed ${seed}`);
    }
  }
});

test("colouring presets: grids and mazes pass, odd graphs fail", () => {
  const expected = { maze: true, grid: true, odd: false, diagonal: false };
  for (const p of lesson("bipartite").lab.presets) {
    const { graph, open } = p.make(9);
    assert.equal(E.isBipartite(graph, open).ok, expected[p.id], p.id);
  }
});

test("numbers quoted in lessons and quizzes agree with the engine", () => {
  const make = (id, preset) => lesson(id).lab.presets.find((p) => p.id === preset).make(1).graph;
  assert.equal(E.countSpanningTrees(make("counting", "k4")), 16n);
  assert.equal(E.countSpanningTrees(make("counting", "k5")), 125n);
  assert.equal(E.countSpanningTrees(make("counting", "grid23")), 15n);
  assert.equal(E.countSpanningTrees(E.gridGraph(2, 2)), 4n);
  assert.equal(E.countSpanningTrees(E.gridGraph(3, 3)), 192n);
  assert.equal(E.countSpanningTrees(E.gridGraph(4, 4)), 100352n);
  assert.equal(E.gridGraph(3, 4).edges.length, 17);
  assert.equal(E.gridGraph(10, 10).edges.length, 180);
});

test("randomized DFS on the complete graph K4 only yields paths", () => {
  const graph = lesson("counting").lab.presets.find((p) => p.id === "k4").make(1).graph;
  for (let seed = 1; seed <= 200; seed += 1) {
    const { tree } = E.traceCarve(graph, seed).result;
    assert.ok(Math.max(...E.degrees(graph, tree)) <= 2, `seed ${seed} produced a star`);
  }
});
