/* Stand-in for GSAP and ScrollTrigger when the CDN scripts do not load, so the
   game still starts and plays. It does nothing when the real libraries are there.
   Plain object values (maze build, player position, search progress) are
   animated linearly; page decoration is skipped, so elements keep the look the
   style sheet gives them. */
(function (root) {
  "use strict";

  if (root.gsap && root.ScrollTrigger) return;

  const reduced = Boolean(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const CONTROL = new Set(["duration", "delay", "ease", "onUpdate", "onComplete", "overwrite", "stagger",
    "repeat", "yoyo", "scrollTrigger"]);
  const STYLES = ["opacity", "width", "height"];   // the only element styles that carry state
  let tweens = [];
  const tickers = [];

  const isElement = (t) => typeof Element !== "undefined" && t instanceof Element;

  function targetsOf(target) {
    if (typeof target === "string") return Array.from(document.querySelectorAll(target));
    if (Array.isArray(target) || (root.NodeList && target instanceof NodeList)) return Array.from(target);
    return target ? [target] : [];
  }

  function style(el, vars, names) {
    for (const name of names) {
      if (!(name in vars)) continue;
      const value = vars[name];
      el.style[name] = typeof value === "number" && name !== "opacity" ? value + "px" : String(value);
    }
  }

  function kill(targets) {
    tweens = tweens.filter((t) => !t.targets.some((x) => targets.includes(x)));
  }

  /* kind: "to" (also used for fromTo, with `from`), "from", or "call". */
  function tween(kind, target, vars, from, offset) {
    const targets = targetsOf(target);
    const decorative = Boolean(vars.scrollTrigger) || vars.repeat === -1;
    const item = {
      targets, vars, from, kind, decorative,
      start: performance.now() + 1000 * ((offset || 0) + (vars.delay || 0)),
      length: reduced || kind !== "to" ? 0 : 1000 * (vars.duration === undefined ? 0.5 : vars.duration),
      base: null,
      kill() { tweens = tweens.filter((t) => t !== item); },
    };
    if (vars.overwrite === true) kill(targets);
    else if (vars.overwrite === "auto") {
      // drop only older tweens whose every value this one replaces
      const keys = (v) => Object.keys(v).filter((k) => !CONTROL.has(k));
      tweens = tweens.filter((t) => !(t.targets.some((x) => targets.includes(x)) && keys(t.vars).every((k) => k in vars)));
    }
    if (!decorative) tweens.push(item);
    return item;
  }

  function advance(item, now) {
    const { targets, vars, kind } = item;
    const done = now >= item.start + item.length;
    const p = done || !item.length ? 1 : (now - item.start) / item.length;
    if (kind === "to") {
      if (!item.base) {
        item.base = targets.map((t) => {
          if (isElement(t)) return null;
          const values = {};
          for (const key of Object.keys(vars)) {
            if (CONTROL.has(key) || typeof vars[key] !== "number") continue;
            values[key] = item.from && key in item.from ? item.from[key] : Number(t[key]) || 0;
          }
          return values;
        });
      }
      targets.forEach((t, i) => {
        if (isElement(t)) { if (done) style(t, vars, STYLES); return; }
        for (const [key, start] of Object.entries(item.base[i])) t[key] = done ? vars[key] : start + (vars[key] - start) * p;
      });
    }
    if (vars.onUpdate) vars.onUpdate();
    if (done) {
      item.kill();
      if (vars.onComplete) vars.onComplete();
    }
    if (kind === "call" && done) item.fn();
  }

  function frame() {
    const now = performance.now();
    for (const item of tweens.slice()) {
      if (now < item.start || !tweens.includes(item)) continue;
      try { advance(item, now); } catch (err) { item.kill(); console.error(err); }
    }
    for (const fn of tickers) {
      try { fn(now / 1000); } catch (err) { console.error(err); }
    }
    root.requestAnimationFrame(frame);
  }

  function call(seconds, fn, offset) {
    const item = tween("call", {}, { delay: seconds }, null, offset);
    item.fn = fn;
    return item;
  }

  function timeline(options = {}) {
    const defaults = options.defaults || {};
    const children = [];
    const base = options.delay || 0;
    let end = 0;
    let finish = null;
    function place(position, vars, make) {
      let at = end;
      if (typeof position === "number") at = position;
      else if (typeof position === "string" && position.startsWith("-=")) at = Math.max(0, end - Number(position.slice(2)));
      const child = make(base + at);
      children.push(child);
      end = Math.max(end, at + (vars.delay || 0) + child.length / 1000);
      if (options.onComplete) {
        if (finish) finish.kill();
        finish = call(end, options.onComplete, base);
      }
      return api;
    }
    const merged = (vars) => Object.assign({}, defaults, vars);
    const api = {
      to: (t, v, pos) => place(pos, merged(v), (off) => tween("to", t, merged(v), null, off)),
      from: (t, v, pos) => place(pos, merged(v), (off) => tween("from", t, merged(v), null, off)),
      fromTo: (t, f, v, pos) => place(pos, merged(v), (off) => tween("to", t, merged(v), f, off)),
      add: (fn, pos) => place(pos, {}, (off) => call(0, fn, off)),
      kill() { children.forEach((c) => c.kill()); if (finish) finish.kill(); },
    };
    return api;
  }

  root.gsap = {
    isFallback: true,
    registerPlugin() {},
    globalTimeline: { timeScale() {} },
    ticker: { add(fn) { tickers.push(fn); }, lagSmoothing() {} },
    to: (target, vars) => tween("to", target, vars),
    from: (target, vars) => tween("from", target, vars),
    fromTo: (target, from, vars) => tween("to", target, vars, from),
    set(target, vars) { targetsOf(target).forEach((t) => { if (isElement(t)) style(t, vars, ["width", "height"]); else Object.assign(t, vars); }); },
    timeline,
    delayedCall: (seconds, fn) => call(seconds, fn),
    killTweensOf: (target) => kill(targetsOf(target)),
    quickTo: () => () => {},
    matchMedia: () => ({ add() {} }),
    utils: { toArray: targetsOf },
  };
  root.ScrollTrigger = { create() {}, batch() {}, refresh() {}, update() {} };
  document.documentElement.classList.add("no-motion-library");
  console.warn("GSAP did not load; running with plain animations.");
  root.requestAnimationFrame(frame);
})(window);
