import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import type { Expense, ExpenseDraft } from "@/lib/types";

type StoreRow = {
  id: string;
  amount: number;
  merchant: string;
  category: string;
  date: string;
  source: string;
  kind: string;
  note: string;
  ref_id: string | null;
  created_at: string;
  updated_at: string;
};

function rowToExpense(row: StoreRow): Expense {
  return {
    id: row.id,
    amount: Number(row.amount),
    merchant: row.merchant,
    category: row.category as Expense["category"],
    date: row.date,
    source: row.source as Expense["source"],
    kind: row.kind === "credit" ? "credit" : "debit",
    note: row.note,
    refId: row.ref_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getPostgresUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
}

async function getSqliteDb() {
  const { DatabaseSync } = await import("node:sqlite");
  const baseDir = process.env.VERCEL
    ? "/tmp/trackloop-data"
    : path.join(process.cwd(), "data");
  fs.mkdirSync(baseDir, { recursive: true });
  const dbPath = path.join(baseDir, "trackloop.db");
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS ingested_expenses (
      id TEXT PRIMARY KEY,
      amount REAL NOT NULL,
      merchant TEXT NOT NULL,
      category TEXT NOT NULL,
      date TEXT NOT NULL,
      source TEXT NOT NULL,
      kind TEXT NOT NULL,
      note TEXT NOT NULL,
      ref_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ingested_ref ON ingested_expenses (ref_id);
  `);
  return sqlite;
}

async function ensurePgTable(sql: ReturnType<typeof neon<false, false>>) {
  await sql`
    CREATE TABLE IF NOT EXISTS ingested_expenses (
      id TEXT PRIMARY KEY,
      amount DOUBLE PRECISION NOT NULL,
      merchant TEXT NOT NULL,
      category TEXT NOT NULL,
      date TEXT NOT NULL,
      source TEXT NOT NULL,
      kind TEXT NOT NULL,
      note TEXT NOT NULL,
      ref_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;
}

export async function ingestExpensesOnServer(drafts: ExpenseDraft[]): Promise<{
  added: Expense[];
  skippedDuplicates: number;
}> {
  if (drafts.length === 0) return { added: [], skippedDuplicates: 0 };

  const pgUrl = getPostgresUrl();
  const added: Expense[] = [];
  let skippedDuplicates = 0;

  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);

    for (const draft of drafts) {
      if (draft.refId) {
        const existing = (await sql`
          SELECT id FROM ingested_expenses WHERE ref_id = ${draft.refId} LIMIT 1
        `) as { id: string }[];
        if (existing.length > 0) {
          skippedDuplicates += 1;
          continue;
        }
      }

      const now = new Date().toISOString();
      const expense: Expense = {
        id: crypto.randomUUID(),
        amount: draft.amount,
        merchant: draft.merchant.trim() || "Expense",
        category: draft.category,
        date: draft.date,
        source: draft.source ?? "manual",
        kind: draft.kind ?? "debit",
        note: draft.note ?? "",
        refId: draft.refId,
        createdAt: now,
        updatedAt: now,
      };

      await sql`
        INSERT INTO ingested_expenses (
          id, amount, merchant, category, date, source, kind, note, ref_id, created_at, updated_at
        ) VALUES (
          ${expense.id}, ${expense.amount}, ${expense.merchant}, ${expense.category},
          ${expense.date}, ${expense.source}, ${expense.kind}, ${expense.note},
          ${expense.refId ?? null}, ${expense.createdAt}, ${expense.updatedAt}
        )
      `;
      added.push(expense);
    }

    return { added, skippedDuplicates };
  }

  const sqlite = await getSqliteDb();
  const findByRef = sqlite.prepare(
    "SELECT id FROM ingested_expenses WHERE ref_id = ? LIMIT 1",
  );
  const insertStmt = sqlite.prepare(`
    INSERT INTO ingested_expenses (
      id, amount, merchant, category, date, source, kind, note, ref_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const draft of drafts) {
    if (draft.refId) {
      const existing = findByRef.get(draft.refId) as { id: string } | undefined;
      if (existing) {
        skippedDuplicates += 1;
        continue;
      }
    }

    const now = new Date().toISOString();
    const expense: Expense = {
      id: crypto.randomUUID(),
      amount: draft.amount,
      merchant: draft.merchant.trim() || "Expense",
      category: draft.category,
      date: draft.date,
      source: draft.source ?? "manual",
      kind: draft.kind ?? "debit",
      note: draft.note ?? "",
      refId: draft.refId,
      createdAt: now,
      updatedAt: now,
    };

    insertStmt.run(
      expense.id,
      expense.amount,
      expense.merchant,
      expense.category,
      expense.date,
      expense.source,
      expense.kind,
      expense.note,
      expense.refId ?? null,
      expense.createdAt,
      expense.updatedAt,
    );
    added.push(expense);
  }

  return { added, skippedDuplicates };
}

export async function listIngestedExpenses(): Promise<Expense[]> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    const rows = (await sql`
      SELECT id, amount, merchant, category, date, source, kind, note, ref_id, created_at, updated_at
      FROM ingested_expenses
      ORDER BY date DESC, created_at DESC
    `) as StoreRow[];
    return rows.map(rowToExpense);
  }

  const sqlite = await getSqliteDb();
  const rows = sqlite
    .prepare(
      "SELECT id, amount, merchant, category, date, source, kind, note, ref_id, created_at, updated_at FROM ingested_expenses ORDER BY date DESC, created_at DESC",
    )
    .all() as StoreRow[];
  return rows.map(rowToExpense);
}

export async function ackIngestedExpenses(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;

  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`DELETE FROM ingested_expenses WHERE id = ANY(${ids})`;
    return ids.length;
  }

  const sqlite = await getSqliteDb();
  const placeholders = ids.map(() => "?").join(", ");
  const info = sqlite
    .prepare(`DELETE FROM ingested_expenses WHERE id IN (${placeholders})`)
    .run(...ids);
  return Number(info.changes ?? 0);
}
