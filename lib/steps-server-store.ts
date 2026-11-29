import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";

export type StepIngestEvent = {
  id: string;
  date: string;
  mode: "delta" | "total";
  steps: number;
  createdAt: string;
};

type StepRow = {
  id: string;
  date: string;
  mode: string;
  steps: number;
  created_at: string;
};

function rowToEvent(row: StepRow): StepIngestEvent {
  return {
    id: row.id,
    date: row.date,
    mode: row.mode === "total" ? "total" : "delta",
    steps: Number(row.steps),
    createdAt: row.created_at,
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
    CREATE TABLE IF NOT EXISTS ingested_steps (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      mode TEXT NOT NULL,
      steps INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  return sqlite;
}

async function ensurePgTable(sql: ReturnType<typeof neon<false, false>>) {
  await sql`
    CREATE TABLE IF NOT EXISTS ingested_steps (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      mode TEXT NOT NULL,
      steps INTEGER NOT NULL,
      created_at TEXT NOT NULL
    )
  `;
}

export async function ingestStepsOnServer(input: {
  date: string;
  mode: "delta" | "total";
  steps: number;
}): Promise<StepIngestEvent> {
  const event: StepIngestEvent = {
    id: crypto.randomUUID(),
    date: input.date,
    mode: input.mode,
    steps: Math.round(input.steps),
    createdAt: new Date().toISOString(),
  };

  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`
      INSERT INTO ingested_steps (id, date, mode, steps, created_at)
      VALUES (${event.id}, ${event.date}, ${event.mode}, ${event.steps}, ${event.createdAt})
    `;
    return event;
  }

  const sqlite = await getSqliteDb();
  sqlite
    .prepare(
      "INSERT INTO ingested_steps (id, date, mode, steps, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(event.id, event.date, event.mode, event.steps, event.createdAt);
  return event;
}

export async function listIngestedSteps(): Promise<StepIngestEvent[]> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    const rows = (await sql`
      SELECT id, date, mode, steps, created_at
      FROM ingested_steps
      ORDER BY created_at ASC
    `) as StepRow[];
    return rows.map(rowToEvent);
  }

  const sqlite = await getSqliteDb();
  const rows = sqlite
    .prepare(
      "SELECT id, date, mode, steps, created_at FROM ingested_steps ORDER BY created_at ASC",
    )
    .all() as StepRow[];
  return rows.map(rowToEvent);
}

export async function ackIngestedSteps(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;

  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`DELETE FROM ingested_steps WHERE id = ANY(${ids})`;
    return ids.length;
  }

  const sqlite = await getSqliteDb();
  const placeholders = ids.map(() => "?").join(", ");
  const info = sqlite
    .prepare(`DELETE FROM ingested_steps WHERE id IN (${placeholders})`)
    .run(...ids);
  return Number(info.changes ?? 0);
}
