import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const exports = {};
new Function(
  "require",
  "exports",
  ts.transpileModule(fs.readFileSync(new URL("../lib/trainingCoach.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
)((name) => {
  if (name === "@/lib/trainingUtils") return {};
  throw new Error(`Unexpected dependency: ${name}`);
}, exports);

const { suggestNext, estimateOneRepMax } = exports;

test("training suggestions use double progression", () => {
  assert.equal(suggestNext(undefined), null);
  assert.equal(suggestNext([{ weight_kg: 60, reps: 10 }, { weight_kg: 60, reps: 10 }]).weight_kg, 62.5);
  assert.equal(suggestNext([{ weight_kg: 60, reps: 10 }, { weight_kg: 60, reps: 10 }]).reps, 6);
  assert.deepEqual(
    (({ weight_kg, reps }) => ({ weight_kg, reps }))(suggestNext([{ weight_kg: 60, reps: 8 }, { weight_kg: 60, reps: 7 }])),
    { weight_kg: 60, reps: 8 }
  );
  assert.equal(suggestNext([{ weight_kg: 0, reps: 12 }]).reps, 13);
});

test("one-rep max stays within the supported rep range", () => {
  assert.equal(estimateOneRepMax(100, 1), 100);
  assert.equal(estimateOneRepMax(100, 13), null);
  assert.ok(Math.abs(estimateOneRepMax(100, 5) - 116.67) < 0.01);
});
