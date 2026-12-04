/* Spanning tree view: the BFS spanning tree of the maze on the board, computed
   from the same JSON the board is drawn from. Pure functions only (drawing is
   in maze.js, wiring in app.js), so node can test them. */
(function (root) {
  "use strict";

  /* Breadth first search from maze.start over the open passages.
     Cells are [r, c]. Every open passage reachable from the start appears once,
     in treeEdges or in extraEdges. depth is -1 for a cell the start cannot reach. */
  function analyse(maze) {
    const { rows, cols, open_right: right, open_down: down, start, goal } = maze;
    const size = rows * cols;
    const near = Array.from({ length: size }, () => []);
    const edges = [];
    const join = (a, b) => { near[a].push(b); near[b].push(a); edges.push([a, b]); };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v = r * cols + c;
        if (c + 1 < cols && right[r][c]) join(v, v + 1);
        if (r + 1 < rows && down[r][c]) join(v, v + cols);
      }
    }
    const depth = new Array(size).fill(-1);
    const parent = new Array(size).fill(-1);
    const source = start[0] * cols + start[1];
    const queue = [source];
    depth[source] = 0;
    for (let i = 0; i < queue.length; i++) {
      const u = queue[i];
      for (const v of near[u]) {
        if (depth[v] !== -1) continue;
        depth[v] = depth[u] + 1;
        parent[v] = u;
        queue.push(v);
      }
    }
    const cell = (v) => [Math.floor(v / cols), v % cols];
    const treeEdges = [];
    const extraEdges = [];
    for (const [a, b] of edges) {
      if (depth[a] === -1) continue;        // both ends unreachable
      if (parent[b] === a) treeEdges.push({ from: cell(a), to: cell(b), depth: depth[b] });
      else if (parent[a] === b) treeEdges.push({ from: cell(b), to: cell(a), depth: depth[a] });
      else extraEdges.push({ from: cell(a), to: cell(b), depth: Math.max(depth[a], depth[b]) });
    }
    const maxDepth = depth[queue[queue.length - 1]];
    const layerSizes = new Array(maxDepth + 1).fill(0);
    for (const v of queue) layerSizes[depth[v]] += 1;
    return {
      vertices: size,
      edges: edges.length,
      reached: queue.length,
      maxDepth,
      layerSizes,
      cellDepth: Array.from({ length: rows }, (_, r) => depth.slice(r * cols, (r + 1) * cols)),
      goalDepth: depth[goal[0] * cols + goal[1]],
      treeEdges,
      extraEdges,
    };
  }

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const vertices = (n) => plural(n, "vertex", "vertices");

  /* "What you are seeing" / "What you are learning" for the tree grown up to a layer. */
  function caption(tree, layer) {
    const k = Math.max(0, Math.min(tree.maxDepth, Math.floor(layer) || 0));
    const reached = tree.layerSizes.slice(0, k + 1).reduce((a, b) => a + b, 0);
    const inTree = tree.treeEdges.filter((e) => e.depth <= k).length;
    const extra = tree.extraEdges.filter((e) => e.depth <= k).length;
    if (k === 0 && tree.maxDepth > 0) {
      return {
        see: `Layer 0 of ${tree.maxDepth}: only the start vertex is in the tree.`,
        learn: "A graph has vertices (the cells, drawn as squares) and edges (the open passages). "
          + "Breadth first search grows a tree outwards from one root.",
      };
    }
    if (k < tree.maxDepth) {
      const dashed = extra ? ` Dashed non-tree edges so far: ${extra}.` : "";
      const exit = tree.goalDepth === k ? " The exit is in this layer." : "";
      return {
        see: `Layer ${k} of ${tree.maxDepth}: ${plural(tree.layerSizes[k], "new vertex", "new vertices")} (outlined). `
          + `${reached} of ${tree.vertices} vertices reached, tree edges: ${inTree}.${dashed}${exit}`,
        learn: extra
          ? "A dashed edge joins two vertices that the tree already connects, so adding it would close a cycle. The tree leaves it out."
          : `Each new vertex joins by exactly one edge, so ${vertices(reached)} need ${plural(inTree, "edge", "edges")} and no cycle can form. `
            + `Layer ${k} holds the cells whose shortest distance from the start is ${k}.`,
      };
    }
    const all = tree.reached === tree.vertices;
    const exit = tree.goalDepth < 0 ? "The exit cannot be reached." : `The exit is at depth ${tree.goalDepth}.`;
    const see = `Finished: ${tree.reached} of ${vertices(tree.vertices)} reached, last layer ${tree.maxDepth}. `
      + `Tree edges: ${inTree}. Dashed non-tree edges: ${extra}. ${exit}`;
    let learn;
    if (!all) {
      learn = "Some vertices cannot be reached from the start, so this tree spans only the start's connected component.";
    } else if (!extra) {
      learn = `A spanning tree on |V| = ${tree.vertices} vertices has |V| - 1 = ${inTree} edges. Every passage is used, `
        + "so this maze is itself a spanning tree: exactly one simple path joins any two cells.";
    } else {
      learn = `The tree keeps |V| - 1 = ${inTree} edges. Each of the other |E| - |V| + 1 = ${extra} closes one cycle with the tree, `
        + `giving ${plural(extra, "independent cycle", "independent cycles")}. Paths in this tree from the start are shortest paths.`;
    }
    return { see, learn };
  }

  const api = { analyse, caption };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SpanningView = api;
})(typeof window !== "undefined" ? window : globalThis);
