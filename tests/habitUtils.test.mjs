import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

function compile(path, dependencies = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  new Function("require", "exports", code)((name) => {
    if (name in dependencies) return dependencies[name];
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);
  return exports;
}

const dates = compile("../lib/dateUtils.ts");
const habits = compile("../lib/habitUtils.ts", { "@/lib/dateUtils": dates });

test("habit calendars follow Berlin across month boundaries", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-02-28T23:30:00Z") });
  assert.equal(habits.getTodayKey(), "2026-03-01");
  assert.deepEqual(habits.getCurrentMonthDays(), ["2026-03-01"]);
  assert.equal(habits.getCurrentMonthAllDays().length, 31);
  assert.deepEqual(habits.getLastNDays(3), ["2026-02-27", "2026-02-28", "2026-03-01"]);
});
