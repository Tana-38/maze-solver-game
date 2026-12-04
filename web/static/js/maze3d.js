/* Maze3D: a Three.js view of the same state MazeView draws in 2D.
   It owns no game state. Every frame it reads the MazeView it mirrors
   (maze, build, tweened player, trail, explored cells, paths, hint), so moves,
   hints, solves and results animate in 3D with no extra wiring.

   Modes:  "3d"  - a tilted overview you can orbit by dragging with a mouse.
           "fpv" - first person: the camera sits in the player's cell and
                   faces one of four headings; turn() rotates it.
   The camera blends between the two poses, so switching modes is one flight. */

(function () {
  "use strict";

  const HEADINGS = ["up", "right", "down", "left"];
  const DELTA = { up: [-1, 0], right: [0, 1], down: [1, 0], left: [0, -1] };
  const WALL_H = 0.85;
  const WALL_T = 0.1;
  const EYE = 0.42;

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const lerp = (a, b, t) => a + (b - a) * t;

  class Maze3D {
    static supported() {
      if (!window.THREE) return false;
      try {
        const c = document.createElement("canvas");
        return !!(c.getContext("webgl2") || c.getContext("webgl"));
      } catch (e) {
        return false;
      }
    }

    /* options: exploredColor / pathColor (hex numbers) tint one view,
       orbit shares a camera orbit {theta, phi} between several views,
       shadowSize lowers the shadow map for small boards. */
    constructor(host, source, options = {}) {
      const T = window.THREE;
      this.opts = options;
      this.host = host;          // element the canvas covers
      this.src = source;         // the MazeView to mirror
      this.mode = "3d";
      this.active = false;
      this.maze = null;
      this.heading = 0;          // index into HEADINGS
      this.yaw = 0;              // tweened camera yaw in FPV
      this.blend = 0;            // 0 = overview pose, 1 = first person pose
      this.orbit = options.orbit || { theta: 0, phi: 0.62 };
      this.shake = 0;
      this.visible = true;

      this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      // linear output keeps the page's palette exact (sRGB output would wash the darks out)
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = T.PCFSoftShadowMap;
      this.canvas = this.renderer.domElement;
      this.canvas.className = "board__3d";
      this.canvas.setAttribute("aria-hidden", "true");
      host.appendChild(this.canvas);

      this.scene = new T.Scene();
      this.bg = new T.Color(0x0f151b);
      this.scene.background = this.bg;
      this.scene.fog = new T.FogExp2(0x0f151b, 0);
      this.camera = new T.PerspectiveCamera(45, 1, 0.05, 400);

      this.scene.add(new T.HemisphereLight(0xdce8f2, 0x1a2530, 0.6));
      this.sun = new T.DirectionalLight(0xffffff, 0.75);
      this.sun.castShadow = true;
      const sm = options.shadowSize || 2048;
      this.sun.shadow.mapSize.set(sm, sm);
      this.sun.shadow.bias = -0.0008;
      this.scene.add(this.sun, this.sun.target);

      this.root = new T.Group();
      this.scene.add(this.root);
      this.dummy = new T.Object3D();

      this.mats = {
        wall: new T.MeshStandardMaterial({ color: 0xe9eef2, roughness: 0.55, metalness: 0.05 }),
        floor: new T.MeshStandardMaterial({ color: 0x34495c, roughness: 0.92 }),
        ground: new T.MeshStandardMaterial({ color: 0x141c24, roughness: 1 }),
        explored: new T.MeshStandardMaterial({ color: options.exploredColor || 0x5f819b, emissive: options.exploredColor || 0x5f819b, emissiveIntensity: 0.35, roughness: 0.6, transparent: true, opacity: 0.8 }),
        trail: new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0x88a4ba, emissiveIntensity: 0.5, transparent: true, opacity: 0.7 }),
        best: new T.MeshStandardMaterial({ color: 0xffffff, emissive: options.pathColor || 0xa9c3d6, emissiveIntensity: 1.1 }),
        other: new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0x7f8f9c, emissiveIntensity: 0.5, transparent: true, opacity: 0.75 }),
        player: new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xa9c3d6, emissiveIntensity: 0.9, roughness: 0.2 }),
        beacon: new T.MeshBasicMaterial({ color: 0xa9c3d6, transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false }),
        gem: new T.MeshStandardMaterial({ color: 0xdfeaf2, emissive: 0xa9c3d6, emissiveIntensity: 1.4, roughness: 0.15 }),
        ring: new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: T.DoubleSide }),
      };
      this.geo = {
        box: new T.BoxGeometry(1, 1, 1),
        tile: new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      };

      // Things that live across mazes
      this.player = new T.Mesh(new T.SphereGeometry(0.24, 32, 16), this.mats.player);
      this.player.castShadow = true;
      this.playerLight = new T.PointLight(0xa9c3d6, 1.3, 3.5, 2);
      this.player.add(this.playerLight);
      this.goal = new T.Group();
      const beam = new T.Mesh(new T.CylinderGeometry(0.32, 0.32, 8, 32, 1, true), this.mats.beacon);
      beam.position.y = 4;
      this.gem = new T.Mesh(new T.OctahedronGeometry(0.2), this.mats.gem);
      this.gem.position.y = 0.5;
      this.goalLight = new T.PointLight(0xa9c3d6, 1.4, 3, 2);
      this.goalLight.position.y = 0.5;
      this.goal.add(beam, this.gem, this.goalLight);
      this.start = new T.Mesh(new T.RingGeometry(0.26, 0.34, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), this.mats.ring);
      this.hintRing = new T.Mesh(new T.RingGeometry(0.3, 0.38, 48).rotateX(-Math.PI / 2), this.mats.ring.clone());
      this.root.add(this.player, this.goal, this.start, this.hintRing);

      this._bindPointer();
      new ResizeObserver(() => this.resize()).observe(host);
      new IntersectionObserver((e) => { this.visible = e[0].isIntersecting; }, { rootMargin: "80px" }).observe(host);
      this.resize();
    }

    /* ---------------------------------------------------------------- */
    /* Scene for one maze                                                 */
    /* ---------------------------------------------------------------- */
    setMaze(maze) {
      const T = window.THREE;
      this.maze = maze;
      if (this.mazeGroup) {
        this.root.remove(this.mazeGroup);
        this.mazeGroup.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
        if (this.floorGeo) this.floorGeo.dispose();
      }
      const { rows, cols, open_right: R, open_down: D, start } = maze;
      this.ox = -cols / 2;
      this.oz = -rows / 2;
      const g = new T.Group();
      this.mazeGroup = g;

      // floor and a wider ground so the maze sits on something
      this.floorGeo = new T.PlaneGeometry(cols + WALL_T, rows + WALL_T).rotateX(-Math.PI / 2);
      const floor = new T.Mesh(this.floorGeo, this.mats.floor);
      floor.receiveShadow = true;
      const ground = new T.Mesh(this.geo.tile, this.mats.ground);  // shared, so a new maze leaks nothing
      ground.scale.set(cols * 6 + 40, 1, rows * 6 + 40);
      ground.position.y = -0.01;
      ground.receiveShadow = true;
      g.add(ground, floor);

      // wall segments in cell units, nearest the start first (build animation)
      const walls = [];
      const add = (x1, z1, x2, z2, r, c) =>
        walls.push({ x1, z1, x2, z2, d: Math.abs(r - start[0]) + Math.abs(c - start[1]) + Math.random() * 2 });
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (r === 0) add(c, 0, c + 1, 0, r, c);
          if (c === 0) add(0, r, 0, r + 1, r, c);
          if (!R[r][c]) add(c + 1, r, c + 1, r + 1, r, c);
          if (!D[r][c]) add(c, r + 1, c + 1, r + 1, r, c);
        }
      }
      walls.sort((a, b) => a.d - b.d);
      this.walls = walls;
      this.wallMesh = new T.InstancedMesh(this.geo.box, this.mats.wall, walls.length);
      this.wallMesh.castShadow = true;
      this.wallMesh.receiveShadow = true;
      g.add(this.wallMesh);
      this.lastBuild = -1;

      const cells = rows * cols;
      this.exploredMesh = this._instanced(this.geo.box, this.mats.explored, cells);
      this.trailMesh = this._instanced(this.geo.box, this.mats.trail, cells * 2);
      this.otherMesh = this._instanced(this.geo.box, this.mats.other, cells);
      this.bestMesh = this._instanced(this.geo.box, this.mats.best, cells);
      g.add(this.exploredMesh, this.trailMesh, this.otherMesh, this.bestMesh);
      this.root.add(g);

      this._place(this.start, maze.start, 0.012);
      this._place(this.goal, maze.goal, 0);

      // sun and its shadow box sized to the maze
      const S = Math.max(rows, cols);
      this.sun.position.set(-0.45 * S, 1.1 * S, 0.7 * S);
      const sc = this.sun.shadow.camera;
      sc.left = sc.bottom = -S * 0.8;
      sc.right = sc.top = S * 0.8;
      sc.near = 0.1;
      sc.far = S * 4;
      sc.updateProjectionMatrix();

      // face the first open corridor from the start
      this.heading = 0;
      for (let i = 0; i < 4; i++) {
        if (this._open(maze.start, HEADINGS[i])) { this.heading = i; break; }
      }
      this.yaw = this.heading * Math.PI / 2;
      if (!this.opts.orbit) this.orbit.theta = 0;  // a shared orbit keeps where the user turned it
    }

    _instanced(geo, mat, n) {
      const m = new window.THREE.InstancedMesh(geo, mat, Math.max(1, n));
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(window.THREE.DynamicDrawUsage);
      return m;
    }

    _grow(key, n) {
      const mesh = this[key];
      if (n <= mesh.instanceMatrix.count) return mesh;
      const next = this._instanced(mesh.geometry, mesh.material, n * 2);
      this.mazeGroup.remove(mesh);
      mesh.dispose();
      this.mazeGroup.add(next);
      this[key] = next;
      return next;
    }

    _open(cell, dir) {
      return this.src.canMove(cell, dir);
    }

    _place(obj, cell, y) {
      obj.position.set(this.ox + cell[1] + 0.5, y, this.oz + cell[0] + 0.5);
    }

    /* ---------------------------------------------------------------- */
    /* Mode and controls                                                  */
    /* ---------------------------------------------------------------- */
    setMode(mode, instant) {
      this.mode = mode;
      const target = mode === "fpv" ? 1 : 0;
      if (mode === "fpv") this._snapHeading();
      if (instant || !window.gsap) { this.blend = target; return; }
      window.gsap.to(this, { blend: target, duration: 1.4, ease: "power3.inOut", overwrite: true });
    }

    /* In first person the arrow keys are relative to where you face. */
    facing() { return HEADINGS[this.heading]; }
    behind() { return HEADINGS[(this.heading + 2) % 4]; }

    turn(step) {
      this.heading = (this.heading + step + 4) % 4;
      const target = Math.round(this.yaw / (Math.PI / 2)) * (Math.PI / 2) + step * Math.PI / 2;
      if (window.gsap) window.gsap.to(this, { yaw: target, duration: 0.28, ease: "power2.out", overwrite: "auto" });
      else this.yaw = target;
    }

    bump() { this.shake = 1; }

    /* Point the first person camera at the overview's view direction, so the
       swoop from 3D to FPV keeps the maze the way round you were seeing it. */
    _snapHeading() {
      if (this.blend > 0.5) return;
      const k = Math.round((Math.PI - this.orbit.theta) / (Math.PI / 2));
      const want = ((k % 4) + 4) % 4;
      const p = this.src.player;
      const cell = p ? [Math.round(p.y), Math.round(p.x)] : null;
      // prefer an open corridor if the screen-aligned heading faces a wall
      let h = want;
      if (cell && !this._open(cell, HEADINGS[want])) {
        for (const d of [1, 3, 2]) if (this._open(cell, HEADINGS[(want + d) % 4])) { h = (want + d) % 4; break; }
      }
      this.heading = h;
      this.yaw = h * Math.PI / 2;
    }

    _bindPointer() {
      let drag = null;
      this.canvas.addEventListener("pointerdown", (e) => {
        if (e.pointerType !== "mouse" || this.mode !== "3d") return;
        drag = { x: e.clientX, y: e.clientY, theta: this.orbit.theta, phi: this.orbit.phi };
        this.canvas.setPointerCapture(e.pointerId);
        this.canvas.classList.add("is-dragging");
      });
      this.canvas.addEventListener("pointermove", (e) => {
        if (!drag) return;
        this.orbit.theta = drag.theta - (e.clientX - drag.x) * 0.008;
        this.orbit.phi = Math.max(0.12, Math.min(1.15, drag.phi - (e.clientY - drag.y) * 0.006));
      });
      const end = () => { drag = null; this.canvas.classList.remove("is-dragging"); };
      this.canvas.addEventListener("pointerup", end);
      this.canvas.addEventListener("pointercancel", end);
    }

    resize() {
      const w = this.host.clientWidth;
      const h = this.host.clientHeight;
      if (!w || !h) return;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }

    /* ---------------------------------------------------------------- */
    /* Per frame                                                          */
    /* ---------------------------------------------------------------- */
    frame(time) {
      if (!this.active || !this.visible || !this.maze) return;
      const src = this.src;
      const { rows, cols } = this.maze;
      const d = this.dummy;

      // walls rise outward from the start, driven by the 2D view's build tween
      const build = src.build;
      if (build !== this.lastBuild) {
        const n = this.walls.length;
        for (let i = 0; i < n; i++) {
          const w = this.walls[i];
          const t = easeOut(clamp01((build * 1.35 - (i / n)) / 0.35));
          const h = Math.max(0.0001, WALL_H * t);
          const horiz = w.z1 === w.z2;
          d.position.set(this.ox + (w.x1 + w.x2) / 2, h / 2, this.oz + (w.z1 + w.z2) / 2);
          d.rotation.set(0, 0, 0);
          d.scale.set(horiz ? 1 + WALL_T : WALL_T, h, horiz ? WALL_T : 1 + WALL_T);
          d.updateMatrix();
          this.wallMesh.setMatrixAt(i, d.matrix);
        }
        this.wallMesh.instanceMatrix.needsUpdate = true;
        this.lastBuild = build;
      }

      // explored cells: the newest ones stand tall and settle, so the search
      // frontier reads as a wave rolling through the maze
      const wave = Math.max(6, Math.min(40, (rows * cols) / 12));
      const shown = Math.min(src.explored.length, Math.floor(src.exploredIndex));
      const ex = this._grow("exploredMesh", shown);
      for (let i = 0; i < shown; i++) {
        const [r, c] = src.explored[i];
        const age = (src.exploredIndex - i) / wave;
        const h = 0.025 + 0.4 * Math.max(0, 1 - age) * Math.max(0, 1 - age);
        d.position.set(this.ox + c + 0.5, h / 2, this.oz + r + 0.5);
        d.rotation.set(0, 0, 0);
        d.scale.set(0.86, h, 0.86);
        d.updateMatrix();
        ex.setMatrixAt(i, d.matrix);
      }
      ex.count = shown;
      ex.instanceMatrix.needsUpdate = true;

      // trail (the player's walk) and paths (solution / result)
      this._segments("trailMesh", src.trail, 1, 0.07, 0.02);
      const paths = src.paths || [];
      const best = paths[paths.length - 1];
      const other = paths.length > 1 ? paths[0] : null;
      this._segments("bestMesh", best, null, 0.2, 0.045);
      this._segments("otherMesh", other, null, 0.09, 0.03);

      // player
      const p = src.player;
      // hide only the sphere in first person: its light stays on as a headlamp
      this.player.visible = !!p;
      this.player.material.visible = this.blend < 0.85;
      this.playerLight.intensity = lerp(1.3, 0.75, this.blend);
      this.playerLight.distance = lerp(3.5, 4.5, this.blend);
      if (p) {
        this.player.position.set(this.ox + p.x + 0.5, 0.26 + Math.sin(time * 3) * 0.03, this.oz + p.y + 0.5);
      }

      // hint ring and goal beacon
      this.hintRing.visible = !!src.hint;
      if (src.hint) {
        this._place(this.hintRing, src.hint, 0.02);
        const s = 1 + Math.sin(time * 5) * 0.12;
        this.hintRing.scale.set(s, 1, s);
        this.hintRing.material.opacity = 0.55 + Math.sin(time * 5) * 0.3;
      }
      this.gem.rotation.y = time * 1.4;
      this.gem.position.y = 0.5 + Math.sin(time * 2) * 0.06;
      this.goalLight.intensity = 1.2 + Math.sin(time * 3) * 0.3;

      this._camera(time, rows, cols, p);
      this.renderer.render(this.scene, this.camera);
    }

    /* Draws a walk as thin bars from cell centre to cell centre. */
    _segments(key, path, progress, width, height) {
      let mesh = this[key];
      const cells = path && (path.cells || path);
      const prog = progress != null ? progress : path ? path.progress : 0;
      if (!cells || cells.length < 2 || prog <= 0) { mesh.count = 0; return; }
      const segs = cells.length - 1;
      const total = segs * Math.min(1, prog);
      const need = Math.ceil(total);
      mesh = this._grow(key, need);
      const d = this.dummy;
      let n = 0;
      for (let i = 0; i < segs && i < total; i++) {
        const f = Math.min(1, total - i);
        const [r1, c1] = cells[i];
        const [r2, c2] = cells[i + 1];
        const x1 = c1 + 0.5, z1 = r1 + 0.5;
        const x2 = x1 + (c2 - c1) * f, z2 = z1 + (r2 - r1) * f;
        const horiz = r1 === r2;
        d.position.set(this.ox + (x1 + x2) / 2, height / 2 + 0.004, this.oz + (z1 + z2) / 2);
        d.rotation.set(0, 0, 0);
        const len = Math.abs(horiz ? x2 - x1 : z2 - z1) + width;
        d.scale.set(horiz ? len : width, height, horiz ? width : len);
        d.updateMatrix();
        mesh.setMatrixAt(n++, d.matrix);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }

    _camera(time, rows, cols, p) {
      const T = window.THREE;
      const cam = this.camera;
      const b = this.blend;

      // overview pose: orbit around the centre, distance fitted to the maze
      const fov = lerp(42, 74, b);
      const half = Math.tan((42 * Math.PI) / 360);
      const theta = this.orbit.theta + Math.sin(time * 0.15) * 0.04 * (1 - b);
      // the maze's footprint as seen from this angle, so a diagonal view still fits
      const ct = Math.abs(Math.cos(theta)), st = Math.abs(Math.sin(theta));
      const wide = cols * ct + rows * st;
      const deep = rows * ct + cols * st;
      const fitR = (Math.max(deep * 0.92, wide / Math.max(0.5, cam.aspect)) * 0.62) / half + 1.5;
      const phi = this.orbit.phi;
      const O = new T.Vector3(
        fitR * Math.sin(phi) * Math.sin(theta),
        fitR * Math.cos(phi),
        fitR * Math.sin(phi) * Math.cos(theta)
      );
      const Ot = new T.Vector3(0, 0, 0);

      // first person pose: eye in the player's cell, looking along yaw
      const px = p ? this.ox + p.x + 0.5 : 0;
      const pz = p ? this.oz + p.y + 0.5 : 0;
      const dir = new T.Vector3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const bob = p ? Math.sin(time * 2.2) * 0.008 : 0;
      const F = new T.Vector3(px, EYE + bob, pz).addScaledVector(dir, -0.22);
      const Ft = F.clone().add(dir).setY(EYE - 0.04);

      // ease the path so the swoop arcs over the walls instead of through them
      const arc = Math.sin(b * Math.PI) * Math.max(rows, cols) * 0.25;
      cam.position.lerpVectors(O, F, b);
      cam.position.y += arc;
      const target = new T.Vector3().lerpVectors(Ot, Ft, Math.pow(b, 0.6));
      if (this.shake > 0.001) {
        const s = this.shake * 0.04;
        cam.position.x += (Math.random() - 0.5) * s;
        cam.position.y += (Math.random() - 0.5) * s;
        this.shake *= 0.85;
      }
      cam.fov = fov;
      cam.updateProjectionMatrix();
      cam.lookAt(target);

      // mist closes in when you are inside the maze
      this.scene.fog.density = b * 0.11;
      this.mats.beacon.opacity = lerp(0.16, 0.3, b);
    }
  }

  window.Maze3D = Maze3D;
})();
