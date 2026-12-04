# Future scope

An assessment of the Maze Solver as it stands: what works, what is missing, and what to do next. It separates what the "Learn" change delivered from work that has not been done.

## Strengths

- **The maths is the product.** A maze is a spanning subgraph of a grid graph, and the generators, solvers and checks all work on that one model. Claims such as `|E| = |V| - 1` or "192 spanning trees on a 3 x 3 grid" are computed and tested, not just stated.
- **Small and easy to run.** The web server and API use only the Python standard library. There is no build step and no database.
- **The server referees the game.** Moves are checked against the edge set and the score is computed in Python. The signed, stateless token lets the same code run locally and as a serverless function.
- **Reproducible.** Every maze comes from a seed, which makes bugs, demonstrations and tests repeatable.
- **Tested core.** Generators, solvers, graph properties, game logic, the desktop renderer and the API have automated tests.

## Gaps

Stated plainly, so they are not mistaken for features.

| Area | Gap |
|---|---|
| Score integrity | Without `MAZE_SECRET` the signing key is public, so tokens can be forged. Even with a private key, a player can resend an older token to undo a hint or a longer walk, because the server keeps no state. Scores are fine for practice, not for assessment. |
| Offline use | The main page loads its animation libraries from public CDNs. Without them the game still plays through a small stand-in, but loses its animations. The learn page does not have this dependency. |
| Duplicated logic | Scoring, some graph algorithms and maze generation exist in both Python and JavaScript. Nothing automatically checks that the two agree. The same seed does not give the same maze in the Python generators and in the browser labs. |
| Frontend testing | The pure JavaScript modules have node tests. The main page's interaction code (`app.js`, `maze.js`) and the learn page's screens have no automated browser tests in the repository. |
| Continuous integration | Nothing runs the tests on each push. |
| Accessibility | The game boards are canvases. A screen reader user gets captions and counters but cannot explore the maze cell by cell. No formal audit has been done. |
| Learning data | Progress lives in one browser's `localStorage`. It does not move between devices, a teacher cannot see it, and quiz answers are visible in the page source. |
| Evidence of learning | Nobody has yet measured whether the modules help students. |
| Desktop app | The pygame app uses randomized DFS only. It has no Wilson option, tree view or modules. |
| Weighted mazes | Dijkstra exists in Python and in the labs, but the playable maze is always unweighted. |
| Abuse protection | Request sizes and parameters are bounded, but there is no rate limiting. |
| Written report | `docs/report_notes.md` is still a skeleton. |

## Delivered by the Learn change

- A learn page with eleven modules (graphs, connectivity, spanning trees, BFS and DFS, Kruskal, Prim, Dijkstra and A\*, counting spanning trees, Wilson, bipartite graphs, next steps), each with explore, build or step-by-step labs, a quiz and locally stored progress.
- A browser graph engine for those labs, with node tests.
- On the main page: a Learn link, a button, a module list with progress, and a spanning tree view of the current maze.
- Wilson's algorithm in Python as a fourth generator, with tests for the spanning tree property, reproducibility and rough uniformity on small grids.
- `/learn` and `/learn.html` routes, locally and in the Vercel configuration.
- Input hardening: invalid or negative `Content-Length`, unreadable or deeply nested JSON, `Infinity`, booleans and fractions where whole numbers are expected, nonsensical token contents and odd static file paths now get a 4xx answer.

## Roadmap

Everything below is **future work**. Effort is a rough guess: S is about a day, M about a week, L longer.

### Priority 1: make what exists trustworthy

1. **Continuous integration** (S). Run `pytest` and `node --test tests/js/` on every push.
2. **Browser smoke tests** (M). Load both pages, play a maze, finish a lab, check for console errors. Playwright would be a development-only dependency.
3. **Cross-language checks** (S). Shared fixtures for scoring, spanning tree counts and properties, run by both test suites.
4. **Serve the page libraries locally** (S). A network that blocks CDNs would then get the full look, not only a playable game.
5. **Require `MAZE_SECRET` in production** (S). Refuse to start, or warn loudly, when deployed with the development key.

### Priority 2: improve the learning

6. **Try it with students** (M). A short pre-test and post-test around two or three modules, and notes on where people get stuck. This should steer everything after it.
7. **Accessibility pass** (M). Keyboard and screen reader testing, plus a text description of the maze graph.
8. **Compare generators visually** (M). Dead-end counts, diameters and path lengths over many seeds for DFS, Kruskal, Prim and Wilson, which shows why only Wilson is unbiased.
9. **Weighted mazes in the game** (M). Terrain costs, so that BFS and Dijkstra give different answers on the board.
10. **Export and import of progress** (S). A file the student can hand in or move to another machine, without adding accounts.

### Priority 3: extend the mathematics

11. **More modules** (M each): planarity and the dual spanning tree of a maze, Euler paths, graph colouring beyond two colours, maximum flow and minimum cut.
12. **Other spanning tree methods** (M): Boruvka's algorithm, and Aldous-Broder as a slower second uniform sampler to compare with Wilson.
13. **Other topologies** (L): hexagonal, circular or three-dimensional mazes. The graph code should generalise; drawing and movement would need real work.

### Only with a clear need

14. **Accounts, class dashboards, leaderboards or multiplayer** (L). These need a server-side database, authentication, privacy handling and a different token design. They would change what the project is.
