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
    CREATE TABLE IF NOT EXISTS wallpaper_tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      date TEXT,
      time TEXT,
      done INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);
  return sqlite;
}

async function ensurePgTable(sql: ReturnType<typeof neon<false, false>>) {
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
}

export async function listServerTasks(): Promise<Task[]> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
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
    await ensurePgTable(sql);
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
