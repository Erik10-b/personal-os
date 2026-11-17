import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const exports = {};
new Function(
  "exports",
  ts.transpileModule(fs.readFileSync(new URL("../lib/dateUtils.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
)(exports);

const { todayKey, addDaysToKey, startOfDayUtc, formatTimeInAppZone } = exports;

test("Berlin date does not depend on the server timezone", () => {
  assert.equal(todayKey(new Date("2026-11-14T23:30:00Z")), "2026-11-15");
  assert.equal(todayKey(new Date("2026-07-01T21:59:00Z")), "2026-07-01");
  assert.equal(todayKey(new Date("2026-07-01T22:00:00Z")), "2026-07-02");
});

test("calendar day shifting crosses month and year boundaries", () => {
  assert.equal(addDaysToKey("2026-03-01", -1), "2026-02-28");
  assert.equal(addDaysToKey("2026-12-31", 1), "2027-01-01");
});

test("Berlin midnight respects both daylight saving transitions", () => {
  for (const [day, utcStart] of [
    ["2026-11-15", "2026-11-14T23:00:00.000Z"],
    ["2026-07-01", "2026-06-30T22:00:00.000Z"],
    ["2026-03-29", "2026-03-28T23:00:00.000Z"],
    ["2026-10-25", "2026-10-24T22:00:00.000Z"],
  ]) {
    assert.equal(startOfDayUtc(day).toISOString(), utcStart);
  }
});

test("server-rendered appointment times are always Berlin times", () => {
  assert.equal(formatTimeInAppZone("2026-11-15T08:00:00Z"), "09:00");
});
