/* Learning progress, kept in localStorage under "mazeLearn.v1".
   Nothing here throws: bad, blocked or full storage falls back to memory. */
(function (root) {
  "use strict";

  const KEY = "mazeLearn.v1";
  const MAX_NOTES = 12;
  const MAX_NOTE_LENGTH = 160;
  const MAX_LESSONS = 64;
  const PASS_RATIO = 0.7;
  const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;
  const RESERVED = ["constructor", "prototype"];

  let injected = null;      // storage given to use()
  let useInjected = false;
  let memory = null;        // last known state, used when storage fails
  let writeFailed = false;

  function fresh() {
    return { version: 1, lessons: {} };
  }

  function blankEntry() {
    return { visited: false, lab: false, best: 0, total: 0, seen: [] };
  }

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function validId(id) {
    return typeof id === "string" && ID_PATTERN.test(id) && !RESERVED.includes(id);
  }

  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function cleanNote(text) {
    if (typeof text !== "string") return "";
    const flat = text.replace(/\s+/g, " ").trim();
    return flat.length > MAX_NOTE_LENGTH ? flat.slice(0, MAX_NOTE_LENGTH - 3).trimEnd() + "..." : flat;
  }

  function cleanNotes(list) {
    if (!Array.isArray(list)) return [];
    const notes = [];
    for (const item of list) {
      const note = cleanNote(item);
      if (note && !notes.includes(note)) notes.push(note);
    }
    return notes.slice(-MAX_NOTES);
  }

  function cleanEntry(raw) {
    const entry = blankEntry();
    if (!isObject(raw)) return entry;
    entry.visited = raw.visited === true;
    entry.lab = raw.lab === true;
    if (Number.isInteger(raw.total) && raw.total > 0 && raw.total <= 1000 &&
        Number.isInteger(raw.best) && raw.best >= 0 && raw.best <= raw.total) {
      entry.total = raw.total;
      entry.best = raw.best;
    }
    entry.seen = cleanNotes(raw.seen);
    return entry;
  }

  function sanitise(raw) {
    const state = fresh();
    if (!isObject(raw) || raw.version !== 1 || !isObject(raw.lessons)) return state;
    for (const id of Object.keys(raw.lessons).slice(0, MAX_LESSONS)) {
      if (validId(id) && isObject(raw.lessons[id])) state.lessons[id] = cleanEntry(raw.lessons[id]);
    }
    if (validId(raw.last)) state.last = raw.last;
    return state;
  }

  function copy(state) {
    return sanitise(JSON.parse(JSON.stringify(state)));
  }

  function storage() {
    if (useInjected) return injected;
    try {
      return root.localStorage || null;   // reading the property can itself throw
    } catch (err) {
      return null;
    }
  }

  function load() {
    const store = storage();
    if (store && !writeFailed) {
      try {
        const text = store.getItem(KEY);
        let parsed = null;
        if (typeof text === "string") {
          try { parsed = JSON.parse(text); } catch (err) { parsed = null; }
        }
        memory = sanitise(parsed);
      } catch (err) {
        memory = memory || fresh();
      }
    }
    memory = memory || fresh();
    return copy(memory);
  }

  function save(state) {
    memory = copy(state);
    const store = storage();
    if (!store) { writeFailed = true; return; }
    try {
      store.setItem(KEY, JSON.stringify(memory));
      writeFailed = false;
    } catch (err) {
      writeFailed = true;
    }
  }

  /** True when the next page load will still see the progress. */
  function isPersistent() {
    const store = storage();
    if (!store || writeFailed) return false;
    try {
      const probe = KEY + ".probe";
      store.setItem(probe, "1");
      if (typeof store.removeItem === "function") store.removeItem(probe);
      return true;
    } catch (err) {
      return false;
    }
  }

  function change(id, edit) {
    const state = load();
    if (!validId(id)) return state;
    const entry = has(state.lessons, id) ? state.lessons[id] : blankEntry();
    state.lessons[id] = entry;
    edit(entry, state);
    save(state);
    return load();
  }

  function visit(id) {
    return change(id, (entry, state) => {
      entry.visited = true;
      state.last = id;
    });
  }

  function completeLab(id) {
    return change(id, (entry) => {
      entry.visited = true;
      entry.lab = true;
    });
  }

  function recordQuiz(id, score, total) {
    if (!Number.isInteger(total) || total <= 0 || total > 1000 || !Number.isInteger(score)) return load();
    const marks = Math.min(Math.max(score, 0), total);
    return change(id, (entry) => {
      entry.visited = true;
      // compare ratios without floating point: marks/total >= best/oldTotal
      if (entry.total === 0 || marks * entry.total >= entry.best * total) {
        entry.best = marks;
        entry.total = total;
      }
    });
  }

  function note(id, text) {
    const line = cleanNote(text);
    if (!line) return load();
    return change(id, (entry) => {
      entry.visited = true;
      if (!entry.seen.includes(line)) entry.seen = entry.seen.concat(line).slice(-MAX_NOTES);
    });
  }

  function reset() {
    save(fresh());
    const store = storage();
    if (store && typeof store.removeItem === "function") {
      try { store.removeItem(KEY); writeFailed = false; } catch (err) { writeFailed = true; }
    }
    return load();
  }

  function isDone(entry) {
    return Boolean(entry && entry.lab === true && entry.total > 0 && entry.best / entry.total >= PASS_RATIO);
  }

  function summary(ids) {
    const list = Array.isArray(ids) ? ids : [];
    const state = load();
    let done = 0;
    let next = null;
    for (const id of list) {
      if (has(state.lessons, id) && isDone(state.lessons[id])) done += 1;
      else if (next === null) next = id;
    }
    return {
      done,
      total: list.length,
      percent: list.length ? Math.round((done * 100) / list.length) : 0,
      next,
    };
  }

  function use(storageLike) {
    injected = storageLike || null;
    useInjected = true;
    memory = null;
    writeFailed = false;
  }

  const api = {
    KEY, MAX_NOTES, PASS_RATIO,
    load, visit, completeLab, recordQuiz, note, reset, isDone, summary, use, isPersistent,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LearnProgress = api;
})(typeof window !== "undefined" ? window : globalThis);
