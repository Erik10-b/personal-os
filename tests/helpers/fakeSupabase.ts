/**
 * Minimaler In-Memory-Ersatz für den Supabase-Client, nur für die Aufrufe in app/api/capture/route.ts.
 * Jede Abfrage wartet `latencyMs`, dann läuft sie synchron (= atomar) gegen die Tabellen.
 * Damit verschränken sich parallele Requests wie gegen eine echte Datenbank, und der
 * Primärschlüssel von capture_keys verhält sich wie in Postgres (Fehlercode 23505).
 */

type Row = Record<string, unknown>;
type Filter = { op: "eq" | "is" | "lt"; col: string; value: unknown };

export class FakeDb {
  tables: Record<string, Row[]> = { capture_keys: [], todos: [], events: [], notes: [] };
  latencyMs = 5;
  /** Nächste(n) Insert(s) in diese Tabelle schlagen fehl. */
  failInserts: Record<string, number> = {};
  insertCalls: Record<string, number> = {};
  private nextId = 1;

  client() {
    return { from: (table: string) => new Query(this, table) };
  }

  newId(): string {
    const n = String(this.nextId++).padStart(12, "0");
    return `00000000-0000-4000-8000-${n}`;
  }
}

class Query {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private payload: Row | null = null;
  private filters: Filter[] = [];
  private returning = false;
  private mode: "many" | "single" | "maybeSingle" = "many";

  constructor(private db: FakeDb, private table: string) {}

  insert(row: Row) {
    this.op = "insert";
    this.payload = row;
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.payload = patch;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  select() {
    if (this.op === "insert") this.returning = true;
    return this;
  }
  eq(col: string, value: unknown) {
    this.filters.push({ op: "eq", col, value });
    return this;
  }
  is(col: string, value: unknown) {
    this.filters.push({ op: "is", col, value });
    return this;
  }
  lt(col: string, value: unknown) {
    this.filters.push({ op: "lt", col, value });
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }
  maybeSingle() {
    this.mode = "maybeSingle";
    return this;
  }

  then<T>(resolve: (value: { data: unknown; error: unknown }) => T, reject?: (e: unknown) => T) {
    return new Promise<{ data: unknown; error: unknown }>((r) => setTimeout(() => r(this.run()), this.db.latencyMs)).then(
      resolve,
      reject
    );
  }

  private matches(row: Row): boolean {
    return this.filters.every((f) => {
      const v = row[f.col];
      if (f.op === "eq") return v === f.value;
      if (f.op === "is") return (v ?? null) === f.value;
      return String(v) < String(f.value);
    });
  }

  private run(): { data: unknown; error: unknown } {
    const rows = (this.db.tables[this.table] ??= []);

    if (this.op === "insert") {
      this.db.insertCalls[this.table] = (this.db.insertCalls[this.table] ?? 0) + 1;
      if (this.db.failInserts[this.table]) {
        this.db.failInserts[this.table]--;
        return { data: null, error: { code: "XX000", message: "simulierter Fehler" } };
      }
      const row: Row = { ...this.payload };
      if (this.table === "capture_keys") {
        if (rows.some((r) => r.key === row.key)) {
          return { data: null, error: { code: "23505", message: "duplicate key value" } };
        }
        row.record_id ??= null;
        row.created_at ??= new Date().toISOString();
      } else {
        row.id = this.db.newId();
      }
      rows.push(row);
      return { data: this.returning ? { id: row.id } : null, error: null };
    }

    const hits = rows.filter((r) => this.matches(r));
    if (this.op === "update") {
      hits.forEach((r) => Object.assign(r, this.payload));
      return { data: null, error: null };
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = rows.filter((r) => !hits.includes(r));
      return { data: null, error: null };
    }
    if (this.mode === "many") return { data: hits, error: null };
    if (hits.length === 0) {
      return this.mode === "maybeSingle" ? { data: null, error: null } : { data: null, error: { code: "PGRST116" } };
    }
    return { data: { ...hits[0] }, error: null };
  }
}
