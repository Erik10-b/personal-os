import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const exports = {};
new Function(
  "exports",
  ts.transpileModule(fs.readFileSync(new URL("../lib/trainingSeed.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
)(exports);

const { plannedSets } = exports;

test("template sets are respected when no previous performance exists", () => {
  assert.deepEqual(plannedSets({ sets: 3, reps: 8, weight_kg: 50 }), [
    { position: 1, reps: 8, weight_kg: 50 },
    { position: 2, reps: 8, weight_kg: 50 },
    { position: 3, reps: 8, weight_kg: 50 },
  ]);
  assert.equal(plannedSets({ sets: 1, reps: 10, weight_kg: 0 }).length, 1);
});

test("last completed sets prefill matching positions and repeat the last one if needed", () => {
  const seed = { sets: 3, reps: 8, weight_kg: 50 };
  const previous = [{ reps: 7, weight_kg: 62.5 }, { reps: 6, weight_kg: 62.5 }];
  assert.deepEqual(plannedSets(seed, previous), [
    { position: 1, reps: 7, weight_kg: 62.5 },
    { position: 2, reps: 6, weight_kg: 62.5 },
    { position: 3, reps: 6, weight_kg: 62.5 },
  ]);
  assert.deepEqual(previous, [{ reps: 7, weight_kg: 62.5 }, { reps: 6, weight_kg: 62.5 }]);
});
