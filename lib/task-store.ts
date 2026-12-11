import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import {
  sortSpecialEvents,
  type SpecialEventConfig,
  type Task,
} from "@/lib/tasks";

type TaskRow = {
  id: string;
  title: string;
  type: string;
  date: string | null;
  time: string | null;
  done: number | boolean;
  created_at: string;
};

type SpecialEventRow = {
  id: string;
  title: string;
  target_date: string;
  target_time: string;
  image_data_url: string | null;
  updated_at: string;
};

function rowToEvent(row: SpecialEventRow): SpecialEventConfig {
  return {
    id: row.id,
    title: row.title,
    targetDate: row.target_date,
    targetTime: row.target_time,
    imageDataUrl: row.image_data_url ?? null,
    updatedAt: row.updated_at,
  };
}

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

/** True when deployed on Vercel without a Postgres connection string, falling back to ephemeral /tmp SQLite. */
export function isEphemeralVercelStorage(): boolean {
  return Boolean(process.env.VERCEL && !getPostgresUrl());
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
    CREATE TABLE IF NOT EXISTS special_events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      target_date TEXT NOT NULL,
      target_time TEXT NOT NULL,
      image_data_url TEXT,
      updated_at TEXT NOT NULL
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
  await sql`
    CREATE TABLE IF NOT EXISTS special_events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      target_date TEXT NOT NULL,
      target_time TEXT NOT NULL,
      image_data_url TEXT,
      updated_at TEXT NOT NULL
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

export async function listServerSpecialEvents(): Promise<SpecialEventConfig[]> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    const rows = (await sql`
      SELECT id, title, target_date, target_time, image_data_url, updated_at
      FROM special_events
      ORDER BY target_date ASC, target_time ASC
    `) as SpecialEventRow[];
    return sortSpecialEvents(rows.map(rowToEvent));
  }

  const sqlite = await getSqliteDb();
  const rows = sqlite
    .prepare(
      "SELECT id, title, target_date, target_time, image_data_url, updated_at FROM special_events ORDER BY target_date ASC, target_time ASC",
    )
    .all() as SpecialEventRow[];
  return sortSpecialEvents(rows.map(rowToEvent));
}

export async function upsertServerSpecialEvent(event: SpecialEventConfig): Promise<void> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`
      INSERT INTO special_events (id, title, target_date, target_time, image_data_url, updated_at)
      VALUES (
        ${event.id},
        ${event.title},
        ${event.targetDate},
        ${event.targetTime},
        ${event.imageDataUrl ?? null},
        ${event.updatedAt}
      )
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        target_date = EXCLUDED.target_date,
        target_time = EXCLUDED.target_time,
        image_data_url = EXCLUDED.image_data_url,
        updated_at = EXCLUDED.updated_at
    `;
    return;
  }

  const sqlite = await getSqliteDb();
  sqlite
    .prepare(`
      INSERT INTO special_events (id, title, target_date, target_time, image_data_url, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        target_date = excluded.target_date,
        target_time = excluded.target_time,
        image_data_url = excluded.image_data_url,
        updated_at = excluded.updated_at
    `)
    .run(
      event.id,
      event.title,
      event.targetDate,
      event.targetTime,
      event.imageDataUrl ?? null,
      event.updatedAt,
    );
}

export async function deleteServerSpecialEvent(id: string): Promise<void> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`DELETE FROM special_events WHERE id = ${id}`;
    return;
  }

  const sqlite = await getSqliteDb();
  sqlite.prepare("DELETE FROM special_events WHERE id = ?").run(id);
}
