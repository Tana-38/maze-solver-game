/* Tests for web/static/js/spanning.js (the main page's spanning tree view). */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { analyse, caption } = createRequire(import.meta.url)("../../web/static/js/spanning.js");

/* A rows x cols maze in the API's JSON shape; open(r, c, down) picks the passages. */
function maze(rows, cols, open) {
  const grid = (down) => Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => (down ? r + 1 < rows : c + 1 < cols) && open(r, c, down)));
  return { rows, cols, open_right: grid(false), open_down: grid(true), start: [0, 0], goal: [rows - 1, cols - 1] };
}

test("a perfect maze is its own spanning tree", () => {
  const comb = maze(4, 5, (r, c, down) => !down || c === 0); // every row joined down the left side
  const tree = analyse(comb);
  assert.equal(tree.reached, 20);
  assert.equal(tree.treeEdges.length, 19);
  assert.equal(tree.extraEdges.length, 0);
  assert.equal(tree.goalDepth, 7);
  assert.match(caption(tree, tree.maxDepth).learn, /itself a spanning tree/);
});

test("the full grid leaves |E| - |V| + 1 non-tree edges and keeps BFS distances", () => {
  const tree = analyse(maze(4, 5, () => true));
  assert.equal(tree.edges, 31);
  assert.equal(tree.treeEdges.length, 19);
  assert.equal(tree.extraEdges.length, 31 - 20 + 1);
  tree.cellDepth.forEach((row, r) => row.forEach((d, c) => assert.equal(d, r + c)));
  for (const e of tree.treeEdges) {
    assert.equal(tree.cellDepth[e.to[0]][e.to[1]], tree.cellDepth[e.from[0]][e.from[1]] + 1);
  }
  assert.equal(tree.layerSizes.reduce((a, b) => a + b, 0), 20);
});

test("captions exist for every layer, and out of range layers are clamped", () => {
  const tree = analyse(maze(3, 3, () => true));
  for (let k = -1; k <= tree.maxDepth + 1; k++) {
    const { see, learn } = caption(tree, k);
    assert.ok(see.length > 0 && learn.length > 0);
    assert.doesNotMatch(see + learn, /undefined|NaN/);
  }
  assert.deepEqual(caption(tree, 99), caption(tree, tree.maxDepth));
});

test("unreachable cells and a single cell do not break it", () => {
  const split = analyse(maze(2, 3, (r, c, down) => !down)); // two separate rows
  assert.equal(split.reached, 3);
  assert.equal(split.goalDepth, -1);
  assert.equal(split.treeEdges.length, 2);
  assert.equal(split.extraEdges.length, 0);
  assert.match(caption(split, split.maxDepth).learn, /connected component/);
  const one = analyse(maze(1, 1, () => true));
  assert.equal(one.maxDepth, 0);
  assert.match(caption(one, 0).see, /Finished/);
});
