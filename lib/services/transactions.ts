import { createClient } from "@/lib/supabase/server";
import { todayKey } from "@/lib/dateUtils";
import { TransactionRow } from "@/lib/types";

const PAGE_SIZE = 500;

export async function getTransactions(limit = 200): Promise<TransactionRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .order("occurred_on", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data ?? [];
}

/** Fetch every row in the selected period, even beyond Supabase's per-request row cap. */
export async function getTransactionsSince(sinceKey: string): Promise<TransactionRow[]> {
  const supabase = await createClient();
  const transactions: TransactionRow[] = [];
  let start = 0;

  while (true) {
    const { data, error } = await supabase
      .from("transactions")
      .select("*")
      .gte("occurred_on", sinceKey)
      .order("occurred_on", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + PAGE_SIZE - 1);
    if (error) throw error;
    transactions.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
    start += PAGE_SIZE;
  }

  return transactions;
}

export function summarizeMonth(transactions: TransactionRow[], reference = new Date()) {
  const monthKey = todayKey(reference).slice(0, 7);
  const monthTx = transactions.filter((t) => t.occurred_on.slice(0, 7) === monthKey);

  const income = monthTx.filter((t) => t.type === "income").reduce((sum, t) => sum + t.amount, 0);
  const expense = monthTx.filter((t) => t.type === "expense").reduce((sum, t) => sum + t.amount, 0);

  return { income, expense, balance: income - expense };
}

export function expensesByCategory(transactions: TransactionRow[], reference = new Date()) {
  const monthKey = todayKey(reference).slice(0, 7);

  const map = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== "expense") continue;
    if (t.occurred_on.slice(0, 7) !== monthKey) continue;
    map.set(t.category, (map.get(t.category) ?? 0) + t.amount);
  }

  return Array.from(map.entries()).map(([category, amount]) => ({ category, amount }));
}

export function monthlyTrend(transactions: TransactionRow[], months = 6, reference = new Date()) {
  const buckets = new Map<string, { income: number; expense: number }>();
  const [year, month] = todayKey(reference).split("-").map(Number);

  for (let i = months - 1; i >= 0; i--) {
    const key = new Date(Date.UTC(year, month - 1 - i, 1)).toISOString().slice(0, 7);
    buckets.set(key, { income: 0, expense: 0 });
  }

  for (const t of transactions) {
    const key = t.occurred_on.slice(0, 7);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (t.type === "income") bucket.income += t.amount;
    else bucket.expense += t.amount;
  }

  return Array.from(buckets.entries()).map(([key, val]) => {
    const label = new Date(`${key}-01T12:00:00Z`).toLocaleDateString("de-DE", { month: "short", timeZone: "UTC" });
    return { label, ...val };
  });
}
