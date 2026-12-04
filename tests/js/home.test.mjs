/* The main page lists the modules in plain HTML (so it works without scripts);
   this keeps that list in step with the lessons. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const lessons = createRequire(import.meta.url)("../../web/static/js/learn/lessons.js");
const html = readFileSync(new URL("../../web/static/index.html", import.meta.url), "utf8");

test("the main page lists every module, in order, with its title and link", () => {
  const listed = [...html.matchAll(
    /data-module="([^"]+)" href="learn\.html#\/module\/([^"]+)".*?<span class="module__title">([^<]*)<\/span>/g,
  )];
  assert.deepEqual(listed.map((m) => m[1]), lessons.map((l) => l.id));
  assert.deepEqual(listed.map((m) => m[2]), lessons.map((l) => l.id));
  assert.deepEqual(listed.map((m) => m[3].replaceAll("&amp;", "&")), lessons.map((l) => l.title));
});
