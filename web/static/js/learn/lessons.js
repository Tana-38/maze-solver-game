/* Learn modules: graph theory and spanning trees, taught through the maze game.
 *
 * Data only. Each lesson's lab builds its graphs and traces with LearnEngine.
 * Section bodies are trusted static HTML (p, ul, li, strong, em, code only);
 * every other string is plain text.
 */
(function (root) {
  "use strict";

  const E = typeof require === "function" && typeof module !== "undefined" ? require("./engine.js") : root.LearnEngine;

  /* ------------------------------------------------------------------ */
  /* Graph helpers for the lab presets                                   */
  /* ------------------------------------------------------------------ */
  const toSeed = (seed) => (Number.isFinite(seed) ? Math.abs(Math.floor(seed)) % 2147483647 : 1);
  const allEdges = (graph) => graph.edges.map((e) => e.id);

  /* A hand-laid graph: points = [[label, x, y]], pairs = [[u, v]], all weights 1. */
  function handGraph(points, pairs) {
    return {
      nodes: points.map(([label, x, y], id) => ({ id, label, x, y })),
      edges: pairs.map(([u, v], id) => ({ id, u, v, w: 1 })),
    };
  }

  const complete4 = () => handGraph(
    [["A", 1.5, 0], ["B", 0, 2.6], ["C", 3, 2.6], ["D", 1.5, 1.6]],
    [[0, 1], [0, 2], [1, 2], [0, 3], [1, 3], [2, 3]]
  );

  const complete5 = () => handGraph(
    [["A", 1.5, 0], ["B", 3, 1.15], ["C", 2.45, 3], ["D", 0.55, 3], ["E", 0, 1.15]],
    [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [0, 2], [0, 3], [1, 3], [1, 4], [2, 4]]
  );

  /* A full grid plus one diagonal in the bottom-right square, which closes two triangles. */
  function gridWithDiagonal(rows, cols) {
    const g = E.gridGraph(rows, cols);
    const u = (rows - 2) * cols + (cols - 2);
    const v = rows * cols - 1;
    return { nodes: g.nodes, edges: g.edges.concat([{ id: g.edges.length, u, v, w: 1 }]) };
  }

  /* Keep only the open passages of a maze, renumbering the edges. */
  function passagesOnly(graph, open) {
    return {
      nodes: graph.nodes,
      edges: open.map((old, id) => Object.assign({}, graph.edges[old], { id })),
    };
  }

  /* A maze with a few passages closed again, so it falls apart into a forest. */
  function brokenMaze(rows, cols, seed, closed) {
    const maze = E.mazeGraph(rows, cols, seed, 0);
    const random = E.rng(seed + 17);
    const selected = maze.open.slice();
    for (let i = 0; i < closed && selected.length; i += 1) {
      selected.splice(Math.floor(random() * selected.length), 1);
    }
    return { graph: maze.graph, selected };
  }

  function mazeSearch(trace, rows, cols, seed, extra) {
    const maze = E.mazeGraph(rows, cols, seed, extra);
    return {
      graph: maze.graph,
      open: maze.open,
      trace: trace(maze.graph, 0, rows * cols - 1, maze.open),
    };
  }

  /* The vertex Dijkstra settles last from vertex 0, so the town route is a long one. */
  function farthestFromZero(graph) {
    const order = E.traceDijkstra(graph, 0, null).result.order;
    return order[order.length - 1];
  }

  function weightedMazePaths(trace, rows, cols, seed, extra) {
    const weighted = E.gridGraph(rows, cols, { seed, weighted: true });
    const maze = E.mazeGraph(rows, cols, seed, extra);
    const graph = passagesOnly(weighted, maze.open);
    return { graph, trace: trace(graph, 0, rows * cols - 1) };
  }

  const preset = (id, label, reseed, make) => ({ id, label, reseed, make: (seed) => make(toSeed(seed)) });

  /* ------------------------------------------------------------------ */
  /* Lessons                                                             */
  /* ------------------------------------------------------------------ */
  const LESSONS = [
    {
      id: "graphs",
      number: 1,
      title: "Graphs, vertices and edges",
      short: "Turn a maze into a graph",
      level: "Start",
      minutes: 8,
      learn: [
        "The definition of a simple undirected graph G = (V, E)",
        "Adjacency, neighbourhood and the degree of a vertex",
        "The handshake lemma and why the number of odd-degree vertices is even",
        "How the cells and passages of a maze form a subgraph of the grid graph",
      ],
      see: "Circles are vertices and lines are edges. Click a line to put that edge into the graph or take it out. The readout shows |V|, |E| and the sum of the degrees, so you can check that the sum is always twice |E|.",
      maze: "In the game every cell is a vertex and every open passage is an edge. MazeGraph in src/maze/graph.py stores this as an adjacency list, and a move is accepted only if the edge to the target cell exists.",
      sections: [
        {
          heading: "What a graph is",
          body: "<p>A <strong>simple undirected graph</strong> <code>G = (V, E)</code> is a set <code>V</code> of vertices together with a set <code>E</code> of edges, where each edge is an unordered pair <code>{u, v}</code> of two different vertices. There are no loops and no repeated edges.</p><p>Two vertices are <strong>adjacent</strong> if they share an edge. The <strong>neighbourhood</strong> <code>N(v)</code> is the set of vertices adjacent to <code>v</code>, and the <strong>degree</strong> is <code>deg(v) = |N(v)|</code>. Only these adjacencies matter: moving the vertices around in a drawing does not change the graph.</p>",
        },
        {
          heading: "The handshake lemma",
          body: "<p><strong>Lemma.</strong> The sum of <code>deg(v)</code> over all vertices equals <code>2|E|</code>.</p><p><strong>Proof.</strong> Count the pairs (vertex, edge at that vertex). Counting vertex by vertex gives the sum of the degrees. Counting edge by edge gives <code>2|E|</code>, because every edge has exactly two ends.</p><p><strong>Corollary.</strong> The number of vertices of odd degree is even, since otherwise the sum of the degrees would be odd.</p>",
        },
        {
          heading: "Grid graphs",
          body: "<p>The <strong>grid graph</strong> with <code>m</code> rows and <code>n</code> columns has a vertex for each cell and an edge between cells that share a side. It has <code>mn</code> vertices and <code>m(n-1) + n(m-1)</code> edges: the horizontal ones plus the vertical ones.</p><p>A vertex of the grid has degree at most 4. When both <code>m</code> and <code>n</code> are at least 2, the corners have degree 2.</p>",
        },
      ],
      lab: {
        type: "explore",
        intro: "Switch edges on and off and watch the degrees. Each edge you toggle changes the degree sum by exactly 2.",
        presets: [
          preset("town", "Town map", false, () => {
            const graph = E.sampleGraph("town");
            return { graph, selected: allEdges(graph) };
          }),
          preset("grid", "3 x 3 grid graph", false, () => {
            const graph = E.gridGraph(3, 3);
            return { graph, selected: allEdges(graph) };
          }),
          preset("maze", "4 x 4 maze", true, (seed) => {
            const maze = E.mazeGraph(4, 4, seed, 0);
            return { graph: maze.graph, selected: maze.open };
          }),
        ],
      },
      quiz: [
        {
          q: "A graph has 10 edges. What is the sum of the degrees of its vertices?",
          options: ["10", "20", "5", "It depends on the number of vertices"],
          answer: 1,
          why: "By the handshake lemma the degree sum is 2|E| = 20, whatever the number of vertices.",
        },
        {
          q: "How many edges does the 3 x 4 grid graph have?",
          options: ["12", "24", "17"],
          answer: 2,
          why: "Horizontal edges: 3 rows x 3 = 9. Vertical edges: 4 columns x 2 = 8. Total 17.",
        },
        {
          q: "Which degree sequence cannot belong to any graph?",
          options: ["3, 2, 2, 2", "2, 2, 2", "1, 1, 1, 1", "3, 3, 3, 3"],
          answer: 0,
          why: "3, 2, 2, 2 has sum 9, which is odd. The others are realised by a triangle, two disjoint edges and the complete graph on 4 vertices.",
        },
        {
          q: "In the maze graph, what is a dead-end cell?",
          options: ["A vertex of degree 0", "A vertex of degree 4", "An edge that lies on a cycle", "A vertex of degree 1"],
          answer: 3,
          why: "A dead end has exactly one open passage, so its degree is 1.",
        },
      ],
    },

    {
      id: "connectivity",
      number: 2,
      title: "Paths, cycles and connectivity",
      short: "Components and loops",
      level: "Start",
      minutes: 10,
      learn: [
        "Walks, paths and cycles",
        "Connected components as the classes of an equivalence relation",
        "Bridges: an edge is a bridge exactly when it lies on no cycle",
        "The cycle rank |E| - |V| + k of a graph with k components",
      ],
      see: "Selected lines are the edges of the current graph. The readout shows the number of components k and the cycle rank |E| - |V| + k. Add one edge and see which of the two numbers changes.",
      maze: "A maze is solvable from every cell only if its graph is connected (is_connected in src/analysis/properties.py). Braided levels open extra walls, and each opened wall in a connected maze raises the cycle count by one.",
      sections: [
        {
          heading: "Walks, paths, cycles",
          body: "<p>A <strong>walk</strong> is a sequence of vertices in which consecutive vertices are adjacent. A <strong>path</strong> is a walk with no repeated vertex. A <strong>cycle</strong> is a closed walk of length at least 3 that repeats no vertex except that it ends where it starts.</p><p>If there is a walk from <code>u</code> to <code>v</code> then there is a path: whenever a vertex repeats, cut out the part between the two visits.</p>",
        },
        {
          heading: "Components",
          body: "<p>Say <code>u ~ v</code> if there is a path from <code>u</code> to <code>v</code>. This relation is reflexive, symmetric and transitive, so it is an <strong>equivalence relation</strong>. Its classes are the <strong>connected components</strong>. A graph is <strong>connected</strong> if there is exactly one.</p>",
        },
        {
          heading: "One new edge, two cases",
          body: "<p>Add an edge <code>{u, v}</code> to a graph.</p><ul><li>If <code>u</code> and <code>v</code> were in different components, those two merge. The number of components drops by 1 and no new cycle appears.</li><li>If they were already in the same component, the old path from <code>u</code> to <code>v</code> plus the new edge is a new cycle.</li></ul><p>So <code>|E| - |V| + k</code>, called the <strong>cycle rank</strong>, stays the same in the first case and rises by 1 in the second. It starts at 0 with no edges, is never negative, and is 0 exactly when the graph has no cycle (a <strong>forest</strong>). It counts independent cycles, not all cycles.</p><p>An edge whose removal increases <code>k</code> is a <strong>bridge</strong>. By the argument above, an edge is a bridge exactly when it lies on no cycle.</p>",
        },
      ],
      lab: {
        type: "explore",
        intro: "Join the pieces, then keep adding edges. Predict before each click whether the component count falls or the cycle rank rises.",
        presets: [
          preset("split", "Two islands", false, () => {
            const graph = E.sampleGraph("split");
            return { graph, selected: allEdges(graph) };
          }),
          preset("forest", "Broken maze", true, (seed) => brokenMaze(4, 4, seed, 4)),
          preset("loops", "Maze with loops", true, (seed) => {
            const maze = E.mazeGraph(4, 4, seed, 3);
            return { graph: maze.graph, selected: maze.open };
          }),
          preset("empty", "All walls up", false, () => ({ graph: E.gridGraph(3, 3), selected: [] })),
        ],
      },
      quiz: [
        {
          q: "A forest has 12 vertices and 3 components. How many edges does it have?",
          options: ["11", "12", "9", "8"],
          answer: 2,
          why: "A forest has cycle rank 0, so |E| = |V| - k = 12 - 3 = 9.",
        },
        {
          q: "A connected graph has 20 vertices and 24 edges. What is its cycle rank?",
          options: ["5", "4", "44"],
          answer: 0,
          why: "|E| - |V| + k = 24 - 20 + 1 = 5.",
        },
        {
          q: "You remove an edge that lies on a cycle of a connected graph. What happens?",
          options: ["The graph splits into two components", "The graph stays connected", "It depends on the degrees of the two ends"],
          answer: 1,
          why: "Any walk that used the edge can go the other way round the cycle instead.",
        },
        {
          q: "What is the smallest number of edges a connected graph on 7 vertices can have?",
          options: ["5", "7", "21", "6"],
          answer: 3,
          why: "Starting with 7 components, each edge reduces the count by at most 1, so at least 6 are needed. A path on 7 vertices uses exactly 6.",
        },
      ],
    },

    {
      id: "spanning-trees",
      number: 3,
      title: "Trees and spanning trees",
      short: "A perfect maze is a spanning tree",
      level: "Core",
      minutes: 12,
      learn: [
        "Equivalent definitions of a tree",
        "Why every tree on |V| vertices has exactly |V| - 1 edges",
        "What a spanning tree is and why every connected graph has one",
        "Fundamental cycles: adding one edge to a spanning tree closes exactly one cycle",
      ],
      see: "The lines are the edges of the host graph. Click lines to choose them. The check reports how many edges you have, how many you need, how many components your choice forms and whether it contains a cycle.",
      maze: "A perfect maze is a spanning tree of the grid graph: every cell is reachable and there is exactly one route between any two cells. The Hard level (30 x 30) is perfect. Easy and Medium open some extra walls, so they have loops.",
      sections: [
        {
          heading: "Trees",
          body: "<p>A <strong>tree</strong> is a connected graph with no cycle. For a graph on <code>n</code> vertices these are equivalent:</p><ul><li>it is connected and acyclic;</li><li>it is connected and has <code>n - 1</code> edges;</li><li>it is acyclic and has <code>n - 1</code> edges;</li><li>there is exactly one path between any two vertices.</li></ul>",
        },
        {
          heading: "Why |E| = |V| - 1",
          body: "<p>First, a tree with at least 2 vertices has a <strong>leaf</strong> (degree 1). Take a longest path. Its end cannot have a second neighbour: a neighbour off the path would make the path longer, and a neighbour on the path would make a cycle.</p><p><strong>Induction on n.</strong> With <code>n = 1</code> there are 0 edges. For <code>n</code> at least 2, delete a leaf and its edge. What remains is still a tree on <code>n - 1</code> vertices, so it has <code>n - 2</code> edges. Putting the leaf back gives <code>n - 1</code>.</p>",
        },
        {
          heading: "Spanning trees",
          body: "<p>A <strong>spanning tree</strong> of <code>G</code> is a subgraph that is a tree and contains every vertex of <code>G</code>. Every connected graph has one: while a cycle remains, delete one of its edges. The graph stays connected, and the process must stop.</p><p>If <code>T</code> is a spanning tree and <code>e</code> is an edge of <code>G</code> outside it, then <code>T + e</code> has exactly one cycle: <code>e</code> plus the unique tree path between its ends. Removing any other edge of that cycle gives a different spanning tree. This <strong>exchange step</strong> is the key to the minimum spanning tree proofs later.</p>",
        },
      ],
      lab: {
        type: "build",
        goal: "spanning",
        intro: "Choose edges until you have a spanning tree: |V| - 1 edges, one component, no cycle.",
        presets: [
          preset("square", "Square with a diagonal", false, () => ({ graph: E.sampleGraph("square") })),
          preset("grid3", "3 x 3 grid", false, () => ({ graph: E.gridGraph(3, 3) })),
          preset("town", "Town map", false, () => ({ graph: E.sampleGraph("town") })),
          preset("grid4", "4 x 4 grid", false, () => ({ graph: E.gridGraph(4, 4) })),
        ],
      },
      quiz: [
        {
          q: "How many passages does a perfect 10 x 10 maze have?",
          options: ["100", "99", "180", "81"],
          answer: 1,
          why: "It is a spanning tree on 100 vertices, so it has 99 edges.",
        },
        {
          q: "A graph on 6 vertices has 5 edges. Must it be a tree?",
          options: ["Yes, 5 = 6 - 1 is enough", "Yes, if it has no isolated vertex", "No, it could be a triangle plus other pieces and be disconnected"],
          answer: 2,
          why: "The edge count alone is not enough. A triangle together with a separate path on 3 vertices has 6 vertices and 5 edges but is disconnected. You also need connected or acyclic.",
        },
        {
          q: "You open one wall in a perfect maze. How many cycles does the new graph have?",
          options: ["Exactly one", "None", "Two", "It can be any number"],
          answer: 0,
          why: "The new edge plus the unique old path between its ends is the only cycle.",
        },
        {
          q: "How many leaves does a tree with at least 2 vertices have at minimum?",
          options: ["0", "1", "2"],
          answer: 2,
          why: "Both ends of a longest path are leaves, and a path graph has exactly those two.",
        },
      ],
    },

    {
      id: "bfs-dfs",
      number: 4,
      title: "Breadth-first and depth-first search",
      short: "Two ways to explore a maze",
      level: "Core",
      minutes: 14,
      learn: [
        "How BFS uses a queue and DFS uses a stack or backtracking",
        "Why BFS finds a path with the fewest edges",
        "That each search builds a spanning tree of the component it explores",
        "Why both searches run in O(|V| + |E|) time",
      ],
      see: "Faint lines are walls. The current cell, the waiting cells (frontier), the finished cells and the final path each have their own mark in the legend. The panels show the queue or stack at this exact step.",
      maze: "src/algorithms/solvers.py implements both. The game uses BFS for hints and for the optimal path your walk is scored against. The race view lets you compare how many cells BFS, DFS and A* explore.",
      sections: [
        {
          heading: "One idea, two data structures",
          body: "<p>Both searches keep a <strong>frontier</strong> of discovered but unprocessed vertices and remember the <strong>parent</strong> from which each vertex was reached.</p><ul><li><strong>BFS</strong> takes the oldest frontier vertex (a queue), so it explores in layers of distance 0, 1, 2, ...</li><li><strong>DFS</strong> follows the newest one (a stack, or recursion), going deep and backtracking at dead ends.</li></ul><p>The parent edges form a tree. If the search runs to completion on a connected graph, it is a spanning tree. Each adjacency list is scanned a bounded number of times, so the time is <code>O(|V| + |E|)</code>.</p>",
        },
        {
          heading: "Why BFS gives shortest paths",
          body: "<p><strong>Proof idea.</strong> At every moment the queue holds vertices from at most two neighbouring layers, distance <code>d</code> followed by distance <code>d + 1</code>. By induction on <code>d</code>, every vertex at distance <code>d</code> from the start is discovered before any vertex farther away, and its parent lies in layer <code>d - 1</code>. Following parents back therefore uses exactly <code>d</code> edges.</p><p>This counts edges. With unequal edge weights BFS is no longer enough; see the Dijkstra module.</p>",
        },
        {
          heading: "Trees against loops",
          body: "<p>In a perfect maze there is only one path between start and goal, so BFS and DFS return the same path and differ only in what they explore on the way. With loops, DFS may return a longer route.</p><p>In an undirected graph every non-tree edge of a DFS tree joins a vertex to one of its ancestors. That fact will matter when we ask whether DFS mazes are uniformly random.</p>",
        },
      ],
      lab: {
        type: "trace",
        intro: "Search from the top-left cell to the bottom-right cell. Compare BFS and DFS on a maze without loops, then on one with loops.",
        presets: [
          preset("bfs-perfect", "BFS, perfect maze", true, (seed) => mazeSearch(E.traceBFS, 6, 6, seed, 0)),
          preset("dfs-perfect", "DFS, perfect maze", true, (seed) => mazeSearch(E.traceDFS, 6, 6, seed, 0)),
          preset("bfs-loops", "BFS, maze with loops", true, (seed) => mazeSearch(E.traceBFS, 6, 6, seed, 7)),
          preset("dfs-loops", "DFS, maze with loops", true, (seed) => mazeSearch(E.traceDFS, 6, 6, seed, 7)),
        ],
      },
      quiz: [
        {
          q: "Which structure holds the frontier in breadth-first search?",
          options: ["A stack", "A queue (first in, first out)", "A heap ordered by degree"],
          answer: 1,
          why: "First in, first out keeps vertices in order of distance from the start.",
        },
        {
          q: "On which graphs is BFS guaranteed to find a minimum-length path (fewest edges)?",
          options: ["Only trees", "Only grid graphs", "Only graphs without odd cycles", "Every unweighted graph in which the goal is reachable"],
          answer: 3,
          why: "The layer argument uses no special structure of the graph.",
        },
        {
          q: "In a perfect maze, how do the BFS path and the DFS path from start to goal compare?",
          options: ["They are the same path", "The DFS path is usually longer", "The BFS path is shorter by an even number of moves"],
          answer: 0,
          why: "A tree has exactly one path between two vertices.",
        },
        {
          q: "A BFS visits all 36 cells of a connected 6 x 6 maze graph. How many edges are in its BFS tree?",
          options: ["36", "60", "35"],
          answer: 2,
          why: "Every vertex except the start gets exactly one parent edge.",
        },
      ],
    },

    {
      id: "kruskal",
      number: 5,
      title: "Kruskal and minimum spanning trees",
      short: "Lightest edge that makes no cycle",
      level: "Core",
      minutes: 15,
      learn: [
        "What a minimum spanning tree of a weighted graph is",
        "The cut property and its exchange proof",
        "Kruskal's algorithm: take edges from lightest to heaviest, skipping cycles",
        "How union-find tracks the components quickly",
      ],
      see: "Numbers on the lines are weights. At each step one edge is examined: it is either added to the forest or rejected because its ends are already connected. The panels list the sorted edges and the current components.",
      maze: "generate_maze_kruskal in src/maze/generator.py shuffles all grid edges and opens each one whose two cells are not yet connected. That is Kruskal's algorithm with random weights, using a union-find structure.",
      sections: [
        {
          heading: "The problem",
          body: "<p>Give every edge a weight. A <strong>minimum spanning tree</strong> (MST) is a spanning tree whose total weight is as small as possible. There can be several; if all weights are distinct there is exactly one.</p>",
        },
        {
          heading: "The cut property",
          body: "<p>A <strong>cut</strong> splits <code>V</code> into two non-empty parts. <strong>Property:</strong> if <code>e</code> is a lightest edge crossing a cut, some MST contains <code>e</code>. If it is the only lightest crossing edge, every MST contains it.</p><p><strong>Proof.</strong> Let <code>T</code> be an MST without <code>e</code>. <code>T + e</code> has a cycle, and that cycle must cross the cut a second time, through some edge <code>f</code> of <code>T</code>. Since <code>w(e)</code> is at most <code>w(f)</code>, the tree <code>T + e - f</code> is no heavier than <code>T</code>, so it is also an MST. If <code>w(e)</code> were strictly smaller, it would be lighter than <code>T</code>, which is impossible.</p>",
        },
        {
          heading: "Kruskal's algorithm",
          body: "<p>Sort the edges by weight. Start with every vertex alone. For each edge in order, add it if its ends are in different components, otherwise skip it. Stop after <code>|V| - 1</code> additions.</p><p>When <code>{u, v}</code> is added, it is a lightest edge crossing the cut around the component of <code>u</code>: any lighter edge was examined earlier and now lies inside a component. The same exchange argument, applied step by step, keeps the chosen edges inside some MST.</p><p><strong>Union-find</strong> stores each component as a rooted tree. With path compression and union by rank each operation is almost constant time, so sorting dominates: <code>O(|E| log |E|)</code>.</p>",
        },
      ],
      lab: {
        type: "trace",
        intro: "Watch a forest of small trees merge into one. Before each step, guess whether the next edge will be accepted.",
        presets: [
          preset("town", "Town map", false, () => {
            const graph = E.sampleGraph("town");
            return { graph, trace: E.traceKruskal(graph) };
          }),
          preset("grid3", "3 x 3 weighted grid", true, (seed) => {
            const graph = E.gridGraph(3, 3, { seed, weighted: true });
            return { graph, trace: E.traceKruskal(graph) };
          }),
          preset("grid4", "4 x 4 weighted grid", true, (seed) => {
            const graph = E.gridGraph(4, 4, { seed, weighted: true });
            return { graph, trace: E.traceKruskal(graph) };
          }),
          preset("grid6", "6 x 6 weighted grid", true, (seed) => {
            const graph = E.gridGraph(6, 6, { seed, weighted: true });
            return { graph, trace: E.traceKruskal(graph) };
          }),
        ],
      },
      quiz: [
        {
          q: "When does Kruskal's algorithm reject an edge?",
          options: ["When its weight is larger than the average", "When both of its ends are already in the same component", "When one of its ends has degree 4"],
          answer: 1,
          why: "Adding it would close a cycle.",
        },
        {
          q: "A triangle has edge weights 2, 3 and 7. What is the weight of its minimum spanning tree?",
          options: ["12", "10", "9", "5"],
          answer: 3,
          why: "A spanning tree of a triangle uses 2 of the 3 edges; the cheapest pair is 2 + 3 = 5.",
        },
        {
          q: "In a connected graph, one edge is strictly lighter than all others. Which is true?",
          options: ["It belongs to every minimum spanning tree", "It belongs to some but maybe not all minimum spanning trees", "It may belong to none if it lies on a cycle"],
          answer: 0,
          why: "It is the unique lightest edge across any cut that separates its ends, so the cut property applies.",
        },
        {
          q: "You add 10 to the weight of every edge of a connected graph. What happens to its minimum spanning trees?",
          options: ["Different trees can become minimum", "Their total weight stays the same", "The same trees remain minimum"],
          answer: 2,
          why: "Every spanning tree has |V| - 1 edges, so all totals rise by the same amount, 10(|V| - 1).",
        },
      ],
    },

    {
      id: "prim",
      number: 6,
      title: "Prim: growing one tree",
      short: "Grow a tree across the lightest edge",
      level: "Core",
      minutes: 12,
      learn: [
        "Prim's algorithm: repeatedly add a lightest edge leaving the tree",
        "How each step is a direct use of the cut property",
        "How Prim differs from Kruskal in what it builds along the way",
        "The role of a priority queue and the O(|E| log |V|) running time",
      ],
      see: "The tree grows from one vertex. Candidate edges join a tree vertex to a vertex outside; the step picks a lightest one. The panels show the candidates at this moment.",
      maze: "generate_maze_prim in src/maze/generator.py grows a maze the same way, but it picks a random frontier edge instead of the lightest one. It still produces a spanning tree, because it only ever connects a new cell.",
      sections: [
        {
          heading: "The algorithm",
          body: "<p>Start with one vertex as the tree. While some vertex is outside, take a lightest edge with exactly one end in the tree and add it with its new vertex.</p><p>Every addition attaches a new vertex, so no cycle can form. After <code>|V| - 1</code> additions a connected graph is spanned.</p>",
        },
        {
          heading: "Why the result is minimum",
          body: "<p>The tree vertices and the rest form a <strong>cut</strong>, and Prim takes a lightest edge across it. Suppose the edges chosen so far lie in some MST <code>T</code>. None of them crosses the current cut, so the exchange in the cut property replaces a crossing edge of <code>T</code> that was not yet chosen. Therefore the larger set still lies inside some MST. At the end the chosen edges are that MST.</p>",
        },
        {
          heading: "Prim and Kruskal",
          body: "<ul><li>Prim keeps <strong>one</strong> tree and grows it outwards.</li><li>Kruskal keeps a <strong>forest</strong> and merges trees anywhere in the graph.</li><li>With distinct weights both finish with the same, unique MST, usually adding its edges in a different order.</li></ul><p>With a binary heap as priority queue Prim runs in <code>O(|E| log |V|)</code> on a connected graph. The starting vertex can change the order, and with ties the tree, but not the total weight.</p>",
        },
      ],
      lab: {
        type: "trace",
        intro: "Predict the next edge: look only at edges with one end inside the tree and choose a lightest one.",
        presets: [
          preset("town", "Town map", false, () => {
            const graph = E.sampleGraph("town");
            return { graph, trace: E.tracePrim(graph, 0) };
          }),
          preset("grid3", "3 x 3 weighted grid", true, (seed) => {
            const graph = E.gridGraph(3, 3, { seed, weighted: true });
            return { graph, trace: E.tracePrim(graph, 0) };
          }),
          preset("grid4", "4 x 4, random start", true, (seed) => {
            const graph = E.gridGraph(4, 4, { seed, weighted: true });
            return { graph, trace: E.tracePrim(graph, Math.floor(E.rng(seed + 5)() * graph.nodes.length)) };
          }),
          preset("grid6", "6 x 6 weighted grid", true, (seed) => {
            const graph = E.gridGraph(6, 6, { seed, weighted: true });
            return { graph, trace: E.tracePrim(graph, 0) };
          }),
        ],
      },
      quiz: [
        {
          q: "Which edges are candidates at a step of Prim's algorithm?",
          options: ["All edges not yet chosen", "Edges with both ends in the tree", "Edges with exactly one end in the tree"],
          answer: 2,
          why: "Those are the edges crossing the cut between the tree and the other vertices.",
        },
        {
          q: "All edge weights of a connected graph are distinct. How do the trees found by Prim and Kruskal compare?",
          options: ["They are the same tree", "They have the same weight but different edges", "Prim's is lighter when started at a good vertex"],
          answer: 0,
          why: "Distinct weights give a unique minimum spanning tree, and both algorithms find a minimum one.",
        },
        {
          q: "After Prim has performed k edge additions, how many vertices are in its tree?",
          options: ["k", "k + 1", "2k"],
          answer: 1,
          why: "It starts with one vertex and each added edge brings in one new vertex.",
        },
        {
          q: "Why can Prim never create a cycle?",
          options: ["Because it sorts all edges first", "Because it never picks two edges of equal weight", "Because it stops at the first dead end", "Because every added edge reaches a vertex that was not yet in the tree"],
          answer: 3,
          why: "A new leaf cannot lie on a cycle.",
        },
      ],
    },

    {
      id: "dijkstra",
      number: 7,
      title: "Dijkstra and A* shortest paths",
      short: "Shortest routes with weights",
      level: "Advanced",
      minutes: 16,
      learn: [
        "Dijkstra's algorithm for non-negative edge weights",
        "Why a settled distance can never improve",
        "A*: ordering by distance so far plus an estimate of the distance left",
        "What makes a heuristic admissible and consistent",
        "Why a shortest-path tree is not the same as a minimum spanning tree",
      ],
      see: "Numbers on lines are step costs and the short text beside a vertex shows its distance information. The priority queue panel shows which vertex will be settled next. The final route is marked as the path.",
      maze: "src/algorithms/solvers.py has dijkstra and a_star. The browser game uses steps of cost 1 and offers BFS, DFS and A*, with the Manhattan distance |dr| + |dc| as the A* estimate. Dijkstra with weights is available in the Python code.",
      sections: [
        {
          heading: "Dijkstra's algorithm",
          body: "<p>Keep a tentative distance for each vertex, 0 at the start and infinity elsewhere. Repeatedly <strong>settle</strong> an unsettled vertex of smallest tentative distance and <strong>relax</strong> its edges: replace <code>d(v)</code> by <code>d(u) + w(u,v)</code> if that is smaller.</p><p><strong>Proof idea.</strong> When <code>u</code> is chosen, take any other route to <code>u</code>. At some point it first leaves the settled set, reaching a vertex <code>x</code> with <code>d(x)</code> at least <code>d(u)</code>. The rest of the route cannot subtract anything because weights are <strong>non-negative</strong>. With negative weights this fails.</p><p>With a binary heap the time is <code>O((|V| + |E|) log |V|)</code>.</p>",
        },
        {
          heading: "A* search",
          body: "<p>A* settles the vertex with smallest <code>f(v) = g(v) + h(v)</code>, where <code>g</code> is the distance from the start found so far and <code>h</code> estimates the distance to the goal.</p><ul><li><code>h</code> is <strong>admissible</strong> if it never overestimates the true remaining distance.</li><li><code>h</code> is <strong>consistent</strong> if <code>h(u)</code> is at most <code>w(u,v) + h(v)</code> on every edge and <code>h(goal) = 0</code>. Then a settled vertex never needs to be reopened.</li></ul><p>On a 4-neighbour grid, Manhattan distance times the smallest edge weight is consistent: one step changes it by at most that weight. With <code>h = 0</code>, A* is Dijkstra.</p>",
        },
        {
          heading: "Not a minimum spanning tree",
          body: "<p>Dijkstra builds a <strong>shortest-path tree</strong>: it minimises each distance from the start. An MST minimises the total weight of the tree. In a triangle with sides 2, 2 and 3, starting at an end of the side of weight 3, the shortest-path tree uses that side while the MST uses the two sides of weight 2.</p>",
        },
      ],
      lab: {
        type: "trace",
        intro: "Run Dijkstra and then A* on similar graphs. Count how many vertices each settles before it reaches the goal.",
        presets: [
          preset("town", "Dijkstra, town map", false, () => {
            const graph = E.sampleGraph("town");
            return { graph, trace: E.traceDijkstra(graph, 0, farthestFromZero(graph)) };
          }),
          preset("grid", "Dijkstra, weighted grid", true, (seed) => {
            const graph = E.gridGraph(5, 5, { seed, weighted: true });
            return { graph, trace: E.traceDijkstra(graph, 0, 24) };
          }),
          preset("astar", "A*, weighted grid", true, (seed) => {
            const graph = E.gridGraph(5, 5, { seed, weighted: true });
            return { graph, trace: E.traceAStar(graph, 0, 24) };
          }),
          preset("dijkstra-maze", "Dijkstra, weighted maze", true, (seed) => weightedMazePaths(E.traceDijkstra, 6, 6, seed, 8)),
          preset("astar-maze", "A*, weighted maze", true, (seed) => weightedMazePaths(E.traceAStar, 6, 6, seed, 8)),
        ],
      },
      quiz: [
        {
          q: "What condition on edge weights does Dijkstra's algorithm require?",
          options: ["All weights are distinct", "All weights are non-negative", "All weights are integers"],
          answer: 1,
          why: "The correctness proof uses that extending a route never makes it shorter.",
        },
        {
          q: "When is an A* heuristic admissible?",
          options: ["When it never overestimates the remaining distance", "When it never underestimates the remaining distance", "When it is the same at every vertex of a layer"],
          answer: 0,
          why: "An estimate that is too high could make A* ignore the best route.",
        },
        {
          q: "A* with the heuristic h(v) = 0 for every vertex behaves like which algorithm?",
          options: ["Depth-first search", "Kruskal's algorithm", "Prim's algorithm", "Dijkstra's algorithm"],
          answer: 3,
          why: "f = g, so vertices are settled in order of distance from the start.",
        },
        {
          q: "On a grid where each step costs 1, a cell is 2 rows and 5 columns away from the goal. What is its Manhattan estimate?",
          options: ["5", "10", "7"],
          answer: 2,
          why: "|dr| + |dc| = 2 + 5 = 7.",
        },
      ],
    },

    {
      id: "counting",
      number: 8,
      title: "Counting spanning trees",
      short: "How many perfect mazes exist?",
      level: "Advanced",
      minutes: 14,
      learn: [
        "The Laplacian matrix L = D - A of a graph",
        "Kirchhoff's Matrix-Tree theorem",
        "Cayley's formula n^(n-2) for the complete graph",
        "How quickly the number of perfect mazes grows with grid size",
      ],
      see: "The selected edges form the current graph. The readout shows its exact number of spanning trees. Remove a bridge and the count drops to 0; add edges and watch it climb.",
      maze: "count_spanning_trees in src/analysis/properties.py applies Kirchhoff's theorem with exact fractions. It counts the different perfect mazes on a grid; the web API answers this for grids up to 6 x 6.",
      sections: [
        {
          heading: "The Laplacian",
          body: "<p>Number the vertices. <code>D</code> is the diagonal matrix of degrees and <code>A</code> is the adjacency matrix, with <code>A[i][j] = 1</code> when <code>i</code> and <code>j</code> are adjacent. The <strong>Laplacian</strong> is <code>L = D - A</code>. Each row sums to 0, so <code>det L = 0</code>.</p>",
        },
        {
          heading: "Kirchhoff's Matrix-Tree theorem",
          body: "<p><strong>Theorem.</strong> Delete from <code>L</code> any one row and the matching column. The determinant of what remains is the number of spanning trees.</p><p><strong>Check on a triangle.</strong> The reduced matrix has rows <code>(2, -1)</code> and <code>(-1, 2)</code>. Its determinant is <code>4 - 1 = 3</code>, and a triangle has 3 spanning trees (drop any one edge).</p><p><strong>Proof idea.</strong> <code>L = B B^T</code>, where <code>B</code> is an oriented incidence matrix. The Cauchy-Binet formula expands the reduced determinant over all sets of <code>|V| - 1</code> edges. A set contributes 1 if it is a spanning tree and 0 otherwise.</p>",
        },
        {
          heading: "Large numbers",
          body: "<ul><li>Complete graph on <code>n</code> vertices: <code>n^(n-2)</code> spanning trees (<strong>Cayley's formula</strong>), so 16 for <code>n = 4</code> and 125 for <code>n = 5</code>.</li><li>A cycle on <code>n</code> vertices: <code>n</code>.</li><li>Square grids: 2 x 2 has 4, 3 x 3 has 192, 4 x 4 has 100352.</li></ul><p>Listing the trees soon becomes hopeless, but a determinant takes only <code>O(|V|^3)</code> arithmetic operations. Exact arithmetic is needed, because floating point loses digits on large counts.</p>",
        },
      ],
      lab: {
        type: "explore",
        intro: "Before removing an edge, guess how the number of spanning trees will change.",
        presets: [
          preset("square", "Square with a diagonal", false, () => {
            const graph = E.sampleGraph("square");
            return { graph, selected: allEdges(graph) };
          }),
          preset("k4", "Complete graph on 4", false, () => {
            const graph = complete4();
            return { graph, selected: allEdges(graph) };
          }),
          preset("k5", "Complete graph on 5", false, () => {
            const graph = complete5();
            return { graph, selected: allEdges(graph) };
          }),
          preset("grid23", "2 x 3 grid", false, () => {
            const graph = E.gridGraph(2, 3);
            return { graph, selected: allEdges(graph) };
          }),
          preset("grid4", "4 x 4 grid", false, () => {
            const graph = E.gridGraph(4, 4);
            return { graph, selected: allEdges(graph) };
          }),
        ],
      },
      quiz: [
        {
          q: "How many spanning trees does a cycle on 6 vertices have?",
          options: ["1", "5", "6", "36"],
          answer: 2,
          why: "Removing any one of the 6 edges leaves a spanning tree.",
        },
        {
          q: "By Cayley's formula, how many spanning trees does the complete graph on 4 vertices have?",
          options: ["16", "12", "64"],
          answer: 0,
          why: "4^(4-2) = 16.",
        },
        {
          q: "What does the diagonal entry L[i][i] of the Laplacian equal?",
          options: ["Always 1", "The degree of vertex i", "The number of cycles through vertex i"],
          answer: 1,
          why: "L = D - A, and A has zeros on the diagonal in a simple graph.",
        },
        {
          q: "Two triangles share exactly one vertex. How many spanning trees does this graph have?",
          options: ["6", "5", "8", "9"],
          answer: 3,
          why: "A spanning tree must pick a spanning tree of each triangle independently: 3 x 3 = 9.",
        },
      ],
    },

    {
      id: "wilson",
      number: 9,
      title: "Random spanning trees and Wilson",
      short: "Mazes chosen fairly at random",
      level: "Advanced",
      minutes: 15,
      learn: [
        "What it means to sample a spanning tree uniformly",
        "Loop-erased random walks",
        "Wilson's algorithm",
        "Why randomized depth-first search does not sample uniformly",
      ],
      see: "In the Wilson presets a walk wanders until it hits the tree. Loops in the walk are erased, and what is left is added to the tree. In the carving preset a depth-first search opens walls and backtracks at dead ends. Very long walks are shortened in the replay.",
      maze: "src/maze/generator.py has four generators. generate_maze_wilson picks every perfect maze with equal probability. The default, generate_maze_dfs (randomized depth-first search), tends to make long winding corridors with few branches. DFS, Kruskal and Prim are not uniform in general.",
      sections: [
        {
          heading: "Uniform spanning trees",
          body: "<p>A <strong>uniform spanning tree</strong> is a random spanning tree in which each of the <code>t(G)</code> spanning trees has probability <code>1 / t(G)</code>. A random-looking maze generator need not have this property.</p><p><strong>Example.</strong> The complete graph on 4 vertices has 16 spanning trees. In a DFS tree every non-tree edge joins an ancestor to a descendant. In a complete graph all pairs are edges, so the tree must be a path. Randomized DFS can therefore produce only the 12 paths and never any of the 4 stars.</p>",
        },
        {
          heading: "Wilson's algorithm",
          body: "<p>Put one root vertex in the tree. While some vertex is outside:</p><ul><li>start a <strong>random walk</strong> at an outside vertex, moving to a uniformly random neighbour each step;</li><li><strong>erase loops</strong> in the order they are formed;</li><li>when the walk hits the tree, add the loop-erased path.</li></ul><p><strong>Theorem (Wilson, 1996).</strong> On a finite connected graph the result is a uniform spanning tree, whatever the root and whatever order the starting vertices are taken in.</p>",
        },
        {
          heading: "Why it stops, and what it costs",
          body: "<p>On a finite connected graph a random walk reaches the tree with probability 1, so the algorithm finishes with probability 1. There is no fixed worst-case number of steps, but the expected number is finite. The first walk is usually the longest because the tree is tiny.</p><p>The proof of uniformity views the random choices as stacks of arrows at each vertex and shows that popping cycles gives every tree the same chance. We use the theorem here without that proof.</p>",
        },
      ],
      lab: {
        type: "trace",
        intro: "Follow the walk, see loops disappear, then compare the finished tree with one carved by depth-first search.",
        presets: [
          preset("wilson4", "Wilson, 4 x 4", true, (seed) => {
            const graph = E.gridGraph(4, 4);
            return { graph, trace: E.traceWilson(graph, seed) };
          }),
          preset("wilson6", "Wilson, 6 x 6", true, (seed) => {
            const graph = E.gridGraph(6, 6);
            return { graph, trace: E.traceWilson(graph, seed) };
          }),
          preset("carve6", "DFS carving, 6 x 6", true, (seed) => {
            const graph = E.gridGraph(6, 6);
            return { graph, trace: E.traceCarve(graph, seed) };
          }),
        ],
      },
      quiz: [
        {
          q: "A graph has 192 spanning trees. What probability does a uniform sampler give each one?",
          options: ["1/9", "1/192", "It depends on the shape of the tree"],
          answer: 1,
          why: "Uniform means all spanning trees are equally likely.",
        },
        {
          q: "A walk goes A, B, C, D, B, E. What is its loop erasure?",
          options: ["A, B, C, D, E", "A, C, D, E", "A, B, E"],
          answer: 2,
          why: "Returning to B closes the loop B, C, D, B, which is erased.",
        },
        {
          q: "Why can randomized DFS not sample uniformly from the spanning trees of the complete graph on 4 vertices?",
          options: ["It can only produce paths, so the 4 star trees never appear", "It sometimes produces a cycle", "It always starts at the same vertex, so only 1 tree appears"],
          answer: 0,
          why: "Non-tree edges of a DFS tree join ancestors to descendants, which forces a path in a complete graph.",
        },
        {
          q: "In Wilson's algorithm, when is the current walk added to the tree?",
          options: ["As soon as it makes its first loop", "After a fixed number of steps", "When it has visited every vertex", "When it first reaches a vertex already in the tree"],
          answer: 3,
          why: "At that moment its loop-erased path connects new vertices to the tree.",
        },
      ],
    },

    {
      id: "bipartite",
      number: 10,
      title: "Bipartite graphs and 2-colouring",
      short: "No odd cycles",
      level: "Core",
      minutes: 12,
      learn: [
        "The definition of a bipartite graph",
        "The theorem: bipartite if and only if there is no odd cycle",
        "How BFS either finds a 2-colouring or produces an odd cycle",
        "Why every grid maze is bipartite, and what that says about route lengths",
      ],
      see: "Vertices are put into two classes, shown by the marks and short labels in the legend. If an edge joins two vertices of the same class, the search stops and marks an odd cycle.",
      maze: "is_bipartite in src/analysis/properties.py always succeeds on a maze, because the checkerboard classes (r + c) mod 2 work. So your move count from start to exit differs from the optimal count by an even number.",
      sections: [
        {
          heading: "Definition",
          body: "<p>A graph is <strong>bipartite</strong> if its vertices can be split into two classes so that every edge joins the two classes. Equivalently, it has a proper colouring with 2 colours.</p>",
        },
        {
          heading: "Bipartite if and only if no odd cycle",
          body: "<p><strong>Only if.</strong> Going round a cycle the colour changes at every edge. To end on the starting colour there must be an even number of changes.</p><p><strong>If.</strong> In each component run BFS from a root and colour each vertex by the parity of its distance. An edge joins vertices whose distances differ by at most 1. If an edge <code>{u, v}</code> had equal colours, then <code>u</code> and <code>v</code> are in the same layer. Follow their parents up to the first common ancestor: both branches have the same length <code>k</code>, so with the edge they form a cycle of length <code>2k + 1</code>, which is odd. With no odd cycle this never happens.</p>",
        },
        {
          heading: "Parity in the grid",
          body: "<p>Colour cell <code>(r, c)</code> by <code>(r + c) mod 2</code>. Each step changes exactly one coordinate by 1, so it changes the colour. Hence every walk between two fixed cells has the same parity of length. Every tree and every forest is bipartite too, having no cycle at all.</p>",
        },
      ],
      lab: {
        type: "trace",
        intro: "Watch the two colours spread. On which graphs does the search finish, and on which does it find an odd cycle?",
        presets: [
          preset("maze", "Maze with loops", true, (seed) => {
            const maze = E.mazeGraph(5, 5, seed, 5);
            return { graph: maze.graph, open: maze.open, trace: E.traceColoring(maze.graph, maze.open) };
          }),
          preset("grid", "4 x 4 grid", false, () => {
            const graph = E.gridGraph(4, 4);
            return { graph, trace: E.traceColoring(graph) };
          }),
          preset("odd", "Graph with an odd cycle", false, () => {
            const graph = E.sampleGraph("odd");
            return { graph, trace: E.traceColoring(graph) };
          }),
          preset("diagonal", "Grid with one diagonal", false, () => {
            const graph = gridWithDiagonal(4, 4);
            return { graph, trace: E.traceColoring(graph) };
          }),
        ],
      },
      quiz: [
        {
          q: "Which of these graphs is not bipartite?",
          options: ["A cycle on 8 vertices", "A tree on 8 vertices", "A cycle on 7 vertices", "A 3 x 3 grid graph"],
          answer: 2,
          why: "A cycle of length 7 is odd.",
        },
        {
          q: "The shortest route from start to exit in a maze has 18 moves. Which length can another walk from start to exit not have?",
          options: ["23", "20", "30"],
          answer: 0,
          why: "The grid is bipartite, so all walks between the two cells have the same parity as 18. 23 is odd.",
        },
        {
          q: "What is the largest number of edges in a bipartite graph on 6 vertices?",
          options: ["15", "9", "6"],
          answer: 1,
          why: "With classes of sizes a and 6 - a there are at most a(6 - a) edges, largest at 3 x 3 = 9.",
        },
        {
          q: "During BFS 2-colouring, what proves that the graph is not bipartite?",
          options: ["Finding a vertex of odd degree", "Finding an edge between two consecutive layers", "Finding any cycle", "Finding an edge between two vertices of the same colour"],
          answer: 3,
          why: "Such an edge, together with the two tree branches, closes an odd cycle.",
        },
      ],
    },

    {
      id: "future",
      number: 11,
      title: "Where spanning trees go next",
      short: "Networks, clusters and robots",
      level: "Advanced",
      minutes: 15,
      learn: [
        "Designing a cheapest connected network with a minimum spanning tree",
        "How Ethernet switches use a spanning tree to avoid loops",
        "Single-linkage clustering and robot coverage as spanning tree problems",
        "Where the easy cases end: Steiner trees, redundancy and open questions",
      ],
      see: "Vertices are sites and the number on each line is the cost of laying that link. Choose links until every site is connected at the least total cost. The check compares your total with the minimum.",
      maze: "A perfect maze and a cheapest cable network are the same kind of object: a spanning tree. Both connect everything without a loop, and in both a single blocked edge cuts the structure in two.",
      sections: [
        {
          heading: "Networks",
          body: "<p><strong>Cabling.</strong> If sites must be connected by direct links with non-negative costs, a minimum spanning tree is a cheapest connected choice. Early work by Boruvka in 1926 was motivated by planning an electricity network. A tree has no spare route: every edge is a bridge, so real designs often add links for reliability.</p><p><strong>Ethernet.</strong> A loop in a switched network can make frames circulate endlessly. The <strong>Spanning Tree Protocol</strong>, designed by Radia Perlman and standardised in IEEE 802.1D, has switches elect a root and block redundant ports, keeping each switch's least-cost route to the root. That is a shortest-path tree, which need not be a minimum spanning tree. Newer variants and alternatives include Rapid Spanning Tree and Shortest Path Bridging.</p><p><strong>Wireless sensor and IoT networks.</strong> The routing protocol RPL (RFC 6550) organises low-power devices into a directed acyclic graph oriented towards a root; following each node's preferred parent gives a tree.</p>",
        },
        {
          heading: "Data and robots",
          body: "<p><strong>Single-linkage clustering.</strong> Treat data points as vertices and distances as weights. Run Kruskal and stop when <code>k</code> components remain: these are the single-linkage clusters. It is the same as building the MST and deleting its <code>k - 1</code> heaviest edges, chosen consistently when weights tie.</p><p><strong>Coverage path planning.</strong> In Spanning Tree Coverage (Gabriely and Rimon), the floor is divided into large cells, each made of four tool-sized squares. The robot builds a spanning tree of the large cells and drives around it, which takes it through every small square of those cells and back to its start. Large cells partly blocked by obstacles need extra care.</p>",
        },
        {
          heading: "Harder and open problems",
          body: "<ul><li><strong>Steiner trees:</strong> if only some sites must be connected and others are optional relay points, finding the cheapest tree is NP-hard.</li><li><strong>Degree limits:</strong> asking for a spanning tree with maximum degree 2 asks for a Hamiltonian path, so degree-limited versions are NP-hard too.</li><li><strong>Faster MSTs:</strong> a randomized algorithm of Karger, Klein and Tarjan runs in expected linear time. Whether a deterministic comparison-based algorithm can run in linear time on every graph is not known.</li><li><strong>Change and distribution:</strong> keeping a tree up to date as links fail, or computing it with no central computer, are active areas of algorithm design.</li></ul><p>For this game, possible extensions to explore include weighted terrain and mazes on other graphs such as 3D or hexagonal grids.</p>",
        },
      ],
      lab: {
        type: "build",
        goal: "minimum",
        intro: "Design a network: connect every site with no loop at the lowest total cost. Try Kruskal's or Prim's rule by hand.",
        presets: [
          preset("town", "Cable the town", false, () => ({ graph: E.sampleGraph("town") })),
          preset("block", "9 sites", true, (seed) => ({ graph: E.gridGraph(3, 3, { seed, weighted: true }) })),
          preset("district", "16 sites", true, (seed) => ({ graph: E.gridGraph(4, 4, { seed, weighted: true }) })),
          preset("city", "25 sites", true, (seed) => ({ graph: E.gridGraph(5, 5, { seed, weighted: true }) })),
        ],
      },
      quiz: [
        {
          q: "What tree does the Ethernet Spanning Tree Protocol aim to keep?",
          options: ["Always a minimum spanning tree of all links", "Least-cost routes from every switch to an elected root", "A depth-first search tree from the newest switch"],
          answer: 1,
          why: "Each switch keeps its cheapest route to the root, which is a shortest-path tree.",
        },
        {
          q: "20 data points are clustered by running Kruskal until 4 components remain. How many edges were added?",
          options: ["19", "4", "15", "16"],
          answer: 3,
          why: "A forest on 20 vertices with 4 components has 20 - 4 = 16 edges.",
        },
        {
          q: "A network is built as a spanning tree. What happens if any single link fails?",
          options: ["The network splits into two parts", "Traffic can always take another route", "Only leaf links matter; others have backups"],
          answer: 0,
          why: "Every edge of a tree is a bridge.",
        },
        {
          q: "Which problem is NP-hard?",
          options: ["Minimum spanning tree", "Shortest path with non-negative weights", "Minimum Steiner tree in a weighted graph", "Testing whether a graph is bipartite"],
          answer: 2,
          why: "The other three have polynomial-time algorithms studied in earlier modules.",
        },
      ],
    },
  ];

  if (typeof module !== "undefined" && module.exports) module.exports = LESSONS;
  else root.LESSONS = LESSONS;
})(typeof window !== "undefined" ? window : globalThis);
