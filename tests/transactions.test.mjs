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
const rows = Array.from({ length: 1201 }, (_, i) => ({
  id: String(i).padStart(5, "0"),
  occurred_on: "2026-11-01",
  type: "expense",
  amount: 100,
  category: "Lebensmittel",
}));
rows.push({ id: "older", occurred_on: "2026-05-31", type: "expense", amount: 999, category: "Alt" });

const requestedPages = [];
const transactions = compile("../lib/services/transactions.ts", {
  "@/lib/dateUtils": dates,
  "@/lib/supabase/server": {
    createClient: async () => ({
      from: () => ({
        select() { return this; },
        gte(_column, key) { this.since = key; return this; },
        order() { return this; },
        async range(from, to) {
          requestedPages.push([from, to]);
          return { data: rows.filter((row) => row.occurred_on >= this.since).slice(from, to + 1), error: null };
        },
      }),
    }),
  },
});

test("financial reporting paginates beyond Supabase's 1000-row default", async () => {
  const result = await transactions.getTransactionsSince("2026-06-01");
  assert.equal(result.length, 1201);
  assert.deepEqual(requestedPages, [[0, 499], [500, 999], [1000, 1499]]);
  assert.ok(result.every((row) => row.occurred_on >= "2026-06-01"));
});

test("month summaries use calendar dates, not an arbitrary server timezone", () => {
  const reference = new Date("2026-11-16T12:00:00Z");
  const input = [
    { occurred_on: "2026-11-01", type: "income", amount: 10000, category: "Gehalt" },
    { occurred_on: "2026-11-05", type: "expense", amount: 3000, category: "Lebensmittel" },
    { occurred_on: "2026-10-31", type: "expense", amount: 5000, category: "Andere" },
  ];
  assert.deepEqual(transactions.summarizeMonth(input, reference), { income: 10000, expense: 3000, balance: 7000 });
  assert.deepEqual(transactions.expensesByCategory(input, reference), [{ category: "Lebensmittel", amount: 3000 }]);
});

test("the six-month trend excludes earlier months but includes its first and last", () => {
  const reference = new Date("2026-11-16T12:00:00Z");
  const trend = transactions.monthlyTrend([
    { occurred_on: "2026-05-31", type: "income", amount: 99 },
    { occurred_on: "2026-06-01", type: "income", amount: 100 },
    { occurred_on: "2026-11-15", type: "expense", amount: 80 },
  ], 6, reference);
  assert.equal(trend.length, 6);
  assert.deepEqual(trend[0], { label: "Jun", income: 100, expense: 0 });
  assert.deepEqual(trend[5], { label: "Nov", income: 0, expense: 80 });
});
