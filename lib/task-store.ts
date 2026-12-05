import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import type { Task } from "@/lib/tasks";

type TaskRow = {
  id: string;
  title: string;
  type: string;
  date: string | null;
  time: string | null;
  done: number | boolean;
  created_at: string;
};

export type StorageMode = "postgres" | "sqlite-local" | "sqlite-tmp";

export type AppLogEntry = {
  id: string;
  source: string;
  level: "info" | "error";
  message: string;
  meta?: string;
  createdAt: string;
};

type LogRow = {
  id: string;
  source: string;
  level: string;
  message: string;
  meta: string | null;
  created_at: string;
};

function rowToTask(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    type: row.type === "timeline" ? "timeline" : "general",
    date: row.date ?? undefined,
    time: row.time ?? undefined,
    done: Boolean(row.done),
    createdAt: row.created_at,
  };
}

function rowToLog(row: LogRow): AppLogEntry {
  return {
    id: row.id,
    source: row.source,
    level: row.level === "error" ? "error" : "info",
    message: row.message,
    meta: row.meta ?? undefined,
    createdAt: row.created_at,
  };
}

function getPostgresUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
}

export function getStorageMode(): StorageMode {
  if (getPostgresUrl()) return "postgres";
  return process.env.VERCEL ? "sqlite-tmp" : "sqlite-local";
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
    CREATE TABLE IF NOT EXISTS wallpaper_tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      date TEXT,
      time TEXT,
      done INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_logs (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      level TEXT NOT NULL,
      message TEXT NOT NULL,
      meta TEXT,
      created_at TEXT NOT NULL
    );
  `);
  return sqlite;
}

async function ensurePgTables(sql: ReturnType<typeof neon<false, false>>) {
  await sql`
    CREATE TABLE IF NOT EXISTS wallpaper_tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      date TEXT,
      time TEXT,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TEXT NOT NULL
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS app_logs (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      level TEXT NOT NULL,
      message TEXT NOT NULL,
      meta TEXT,
      created_at TEXT NOT NULL
    )
  `;
}

export async function listServerTasks(): Promise<Task[]> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTables(sql);
    const rows = (await sql`
      SELECT id, title, type, date, time, done, created_at
      FROM wallpaper_tasks
      ORDER BY created_at DESC
    `) as TaskRow[];
    return rows.map(rowToTask);
  }

  const sqlite = await getSqliteDb();
  const rows = sqlite
    .prepare(
      "SELECT id, title, type, date, time, done, created_at FROM wallpaper_tasks ORDER BY created_at DESC",
    )
    .all() as TaskRow[];
  return rows.map(rowToTask);
}

export async function replaceServerTasks(tasks: Task[]): Promise<void> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTables(sql);
    await sql`DELETE FROM wallpaper_tasks`;
    for (const task of tasks) {
      await sql`
        INSERT INTO wallpaper_tasks (id, title, type, date, time, done, created_at)
        VALUES (
          ${task.id},
          ${task.title},
          ${task.type},
          ${task.date ?? null},
          ${task.time ?? null},
          ${task.done},
          ${task.createdAt}
        )
      `;
    }
    return;
  }

  const sqlite = await getSqliteDb();
  sqlite.exec("DELETE FROM wallpaper_tasks");
  const insert = sqlite.prepare(`
    INSERT INTO wallpaper_tasks (id, title, type, date, time, done, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const task of tasks) {
    insert.run(
      task.id,
      task.title,
      task.type,
      task.date ?? null,
      task.time ?? null,
      task.done ? 1 : 0,
      task.createdAt,
    );
  }
}

export async function appendLogEntry(input: {
  source: string;
  level?: "info" | "error";
  message: string;
  meta?: string;
}): Promise<AppLogEntry> {
  const entry: AppLogEntry = {
    id: globalThis.crypto?.randomUUID?.() ?? `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    source: input.source.trim().slice(0, 32) || "app",
    level: input.level === "error" ? "error" : "info",
    message: input.message.trim().slice(0, 1000) || "(empty log)",
    meta: input.meta?.trim().slice(0, 500) || undefined,
    createdAt: new Date().toISOString(),
  };

  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTables(sql);
    await sql`
      INSERT INTO app_logs (id, source, level, message, meta, created_at)
      VALUES (
        ${entry.id},
        ${entry.source},
        ${entry.level},
        ${entry.message},
        ${entry.meta ?? null},
        ${entry.createdAt}
      )
    `;
    await sql`
      DELETE FROM app_logs
      WHERE id NOT IN (
        SELECT id FROM app_logs ORDER BY created_at DESC LIMIT 60
      )
    `;
    return entry;
  }

  const sqlite = await getSqliteDb();
  sqlite
    .prepare(
      "INSERT INTO app_logs (id, source, level, message, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(
      entry.id,
      entry.source,
      entry.level,
      entry.message,
      entry.meta ?? null,
      entry.createdAt,
    );
  sqlite.exec(`
    DELETE FROM app_logs
    WHERE id NOT IN (
      SELECT id FROM app_logs ORDER BY created_at DESC LIMIT 60
    )
  `);
  return entry;
}

export async function listLogEntries(limit = 50): Promise<AppLogEntry[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 100);
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTables(sql);
    const rows = (await sql`
      SELECT id, source, level, message, meta, created_at
      FROM app_logs
      ORDER BY created_at DESC
      LIMIT ${safeLimit}
    `) as LogRow[];
    return rows.map(rowToLog);
  }

  const sqlite = await getSqliteDb();
  const rows = sqlite
    .prepare(
      "SELECT id, source, level, message, meta, created_at FROM app_logs ORDER BY created_at DESC LIMIT ?",
    )
    .all(safeLimit) as LogRow[];
  return rows.map(rowToLog);
}

export async function clearLogEntries(): Promise<void> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTables(sql);
    await sql`DELETE FROM app_logs`;
    return;
  }

  const sqlite = await getSqliteDb();
  sqlite.exec("DELETE FROM app_logs");
}
