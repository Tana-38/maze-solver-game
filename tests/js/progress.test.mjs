import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const P = require("../../web/static/js/learn/progress.js");

function fakeStorage(initial) {
  const data = new Map();
  if (initial !== undefined) data.set(P.KEY, initial);
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
  };
}

const FRESH = { version: 1, lessons: {} };
const boom = () => { throw new Error("blocked"); };

test("empty storage gives a fresh state", () => {
  P.use(fakeStorage());
  assert.deepEqual(P.load(), FRESH);
});

test("corrupt or wrong-version storage gives a fresh state", () => {
  const bad = ["", "{", "null", "5", "\"text\"", "[]", "{\"version\":2,\"lessons\":{}}",
    "{\"lessons\":{}}", "{\"version\":1}", "{\"version\":1,\"lessons\":[]}"];
  for (const raw of bad) {
    P.use(fakeStorage(raw));
    assert.deepEqual(P.load(), FRESH, raw);
    P.visit("graphs");
    assert.equal(P.load().lessons.graphs.visited, true, raw);
  }
});

test("damaged entries are sanitised field by field", () => {
  const raw = JSON.stringify({
    version: 1,
    lessons: {
      graphs: { visited: "yes", lab: 1, best: 9, total: 3, seen: ["a", "a", 4, "", "  b  c "] },
      prim: { visited: true, lab: true, best: 3, total: 4, seen: "nope" },
      kruskal: null,
      constructor: { visited: true },
      "BAD ID": { visited: true },
    },
    extra: 1,
    last: 42,
  });
  P.use(fakeStorage(raw));
  assert.deepEqual(P.load(), {
    version: 1,
    lessons: {
      graphs: { visited: false, lab: false, best: 0, total: 0, seen: ["a", "b c"] },
      prim: { visited: true, lab: true, best: 3, total: 4, seen: [] },
    },
  });
});

test("a __proto__ key in storage does not pollute objects", () => {
  P.use(fakeStorage("{\"version\":1,\"lessons\":{\"__proto__\":{\"lab\":true}}}"));
  assert.deepEqual(Object.keys(P.load().lessons), []);
  assert.equal({}.lab, undefined);
});

test("visit, completeLab and last visited persist", () => {
  const store = fakeStorage();
  P.use(store);
  P.visit("graphs");
  P.completeLab("graphs");
  P.visit("prim");
  P.use(store);                     // same storage, as after a reload
  const state = P.load();
  assert.equal(state.lessons.graphs.lab, true);
  assert.equal(state.lessons.prim.visited, true);
  assert.equal(state.lessons.prim.lab, false);
  assert.equal(state.last, "prim");
});

test("load returns a copy", () => {
  P.use(fakeStorage());
  P.visit("graphs");
  const state = P.load();
  state.lessons.graphs.lab = true;
  assert.equal(P.load().lessons.graphs.lab, false);
});

test("recordQuiz keeps the best ratio and ignores nonsense", () => {
  P.use(fakeStorage());
  const entry = () => P.load().lessons.graphs;
  P.recordQuiz("graphs", 2, 4);
  assert.deepEqual([entry().best, entry().total], [2, 4]);
  P.recordQuiz("graphs", 1, 4);
  assert.deepEqual([entry().best, entry().total], [2, 4]);
  P.recordQuiz("graphs", 4, 5);
  assert.deepEqual([entry().best, entry().total], [4, 5]);
  P.recordQuiz("graphs", 3, 4);
  assert.deepEqual([entry().best, entry().total], [4, 5]);
  for (const [s, t] of [[1, 0], [NaN, 4], [1.5, 4], [2, -1], ["4", 4], [4, Infinity]]) P.recordQuiz("graphs", s, t);
  assert.deepEqual([entry().best, entry().total], [4, 5]);
  P.recordQuiz("graphs", 99, 5);
  assert.deepEqual([entry().best, entry().total], [5, 5]);
});

test("note trims, dedupes and keeps the newest 12", () => {
  P.use(fakeStorage());
  for (let i = 1; i <= 15; i += 1) P.note("graphs", "note " + i);
  P.note("graphs", "  note   15 ");
  P.note("graphs", "   ");
  P.note("graphs", null);
  const seen = P.load().lessons.graphs.seen;
  assert.equal(seen.length, 12);
  assert.equal(seen[0], "note 4");
  assert.equal(seen[11], "note 15");
  P.note("prim", "x".repeat(500));
  assert.ok(P.load().lessons.prim.seen[0].length <= 160);
});

test("invalid ids are ignored", () => {
  P.use(fakeStorage());
  for (const id of [undefined, null, 3, "", "a b", "__proto__", "constructor"]) {
    P.visit(id);
    P.completeLab(id);
    P.note(id, "x");
    P.recordQuiz(id, 1, 1);
  }
  assert.deepEqual(P.load(), FRESH);
});

test("isDone needs the lab and at least 70 percent", () => {
  assert.equal(P.isDone(undefined), false);
  assert.equal(P.isDone(null), false);
  assert.equal(P.isDone({ lab: false, best: 4, total: 4 }), false);
  assert.equal(P.isDone({ lab: true, best: 0, total: 0 }), false);
  assert.equal(P.isDone({ lab: true, best: 2, total: 3 }), false);
  assert.equal(P.isDone({ lab: true, best: 7, total: 10 }), true);
  assert.equal(P.isDone({ lab: true, best: 3, total: 4 }), true);
});

test("summary counts done modules and finds the next one", () => {
  P.use(fakeStorage());
  const ids = ["graphs", "connectivity", "prim"];
  assert.deepEqual(P.summary(ids), { done: 0, total: 3, percent: 0, next: "graphs" });
  P.completeLab("graphs");
  P.recordQuiz("graphs", 3, 3);
  assert.deepEqual(P.summary(ids), { done: 1, total: 3, percent: 33, next: "connectivity" });
  for (const id of ids) { P.completeLab(id); P.recordQuiz(id, 1, 1); }
  assert.deepEqual(P.summary(ids), { done: 3, total: 3, percent: 100, next: null });
  assert.deepEqual(P.summary([]), { done: 0, total: 0, percent: 0, next: null });
  assert.deepEqual(P.summary(undefined), { done: 0, total: 0, percent: 0, next: null });
});

test("reset clears everything", () => {
  const store = fakeStorage();
  P.use(store);
  P.completeLab("graphs");
  P.reset();
  assert.deepEqual(P.load(), FRESH);
  P.use(store);
  assert.deepEqual(P.load(), FRESH);
});

test("blocked storage falls back to memory without throwing", () => {
  P.use({ getItem: boom, setItem: boom, removeItem: boom });
  assert.deepEqual(P.load(), FRESH);
  P.completeLab("graphs");
  P.recordQuiz("graphs", 1, 1);
  assert.equal(P.isDone(P.load().lessons.graphs), true);
  assert.equal(P.isPersistent(), false);
  P.reset();
  assert.deepEqual(P.load(), FRESH);
});

test("a full storage that can still be read does not lose new progress", () => {
  const store = fakeStorage(JSON.stringify(FRESH));
  store.setItem = boom;
  P.use(store);
  P.visit("graphs");
  P.completeLab("graphs");
  assert.equal(P.load().lessons.graphs.lab, true);
  assert.equal(P.isPersistent(), false);
});

test("no storage at all works in memory", () => {
  P.use(null);
  P.visit("graphs");
  assert.equal(P.load().lessons.graphs.visited, true);
  assert.equal(P.isPersistent(), false);
});

test("working storage reports persistent and leaves no probe behind", () => {
  const store = fakeStorage();
  P.use(store);
  assert.equal(P.isPersistent(), true);
  assert.equal(store.data.size, 0);
});
