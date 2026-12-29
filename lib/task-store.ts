import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import {
  sortSpecialEvents,
  type SpecialEventConfig,
  type Task,
} from "@/lib/tasks";
import {
  computePendingAutoInstallments,
  type Investment,
  type InvestmentLog,
} from "@/lib/invest";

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

type InvestmentRow = {
  id: string;
  name: string;
  category: string | null;
  day_of_month: number;
  time: string;
  amount: number | null;
  start_month: string | null;
  paused: number | boolean | null;
  skipped_months: string | null;
  last_paid_month: string | null;
  current_value: number | null;
  value_updated_at: string | null;
  created_at: string;
};

type InvestmentLogRow = {
  id: string;
  investment_id: string;
  month: string;
  amount: number;
  note: string | null;
  paid_at: string;
};

function parseSkippedMonths(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && /^\d{4}-\d{2}$/.test(x))
      : [];
  } catch {
    return [];
  }
}

function rowToInvestment(row: InvestmentRow): Investment {
  return {
    id: row.id,
    name: row.name,
    category: row.category || "Mutual Fund",
    dayOfMonth: Number(row.day_of_month) || 1,
    time: row.time || "09:00",
    amount: row.amount === null || row.amount === undefined ? null : Number(row.amount),
    startMonth: row.start_month ?? null,
    paused: Boolean(row.paused),
    skippedMonths: parseSkippedMonths(row.skipped_months),
    lastPaidMonth: row.last_paid_month ?? null,
    currentValue:
      row.current_value === null || row.current_value === undefined
        ? null
        : Number(row.current_value),
    valueUpdatedAt: row.value_updated_at ?? null,
    createdAt: row.created_at,
  };
}

function rowToInvestmentLog(row: InvestmentLogRow): InvestmentLog {
  return {
    id: row.id,
    investmentId: row.investment_id,
    month: row.month,
    amount: Number(row.amount) || 0,
    note: row.note ?? null,
    paidAt: row.paid_at,
  };
}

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
    CREATE TABLE IF NOT EXISTS investments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Mutual Fund',
      day_of_month INTEGER NOT NULL,
      time TEXT NOT NULL,
      amount INTEGER,
      start_month TEXT,
      paused INTEGER NOT NULL DEFAULT 0,
      skipped_months TEXT,
      last_paid_month TEXT,
      current_value INTEGER,
      value_updated_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS investment_logs (
      id TEXT PRIMARY KEY,
      investment_id TEXT NOT NULL,
      month TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      paid_at TEXT NOT NULL
    );
  `);
  const cols = sqlite
    .prepare("PRAGMA table_info(investments)")
    .all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has("current_value")) {
    sqlite.exec("ALTER TABLE investments ADD COLUMN current_value INTEGER");
  }
  if (!colNames.has("value_updated_at")) {
    sqlite.exec("ALTER TABLE investments ADD COLUMN value_updated_at TEXT");
  }
  if (!colNames.has("category")) {
    sqlite.exec("ALTER TABLE investments ADD COLUMN category TEXT NOT NULL DEFAULT 'Mutual Fund'");
  }
  if (!colNames.has("start_month")) {
    sqlite.exec("ALTER TABLE investments ADD COLUMN start_month TEXT");
  }
  if (!colNames.has("paused")) {
    sqlite.exec("ALTER TABLE investments ADD COLUMN paused INTEGER NOT NULL DEFAULT 0");
  }
  if (!colNames.has("skipped_months")) {
    sqlite.exec("ALTER TABLE investments ADD COLUMN skipped_months TEXT");
  }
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
  await sql`
    CREATE TABLE IF NOT EXISTS investments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Mutual Fund',
      day_of_month INTEGER NOT NULL,
      time TEXT NOT NULL,
      amount INTEGER,
      start_month TEXT,
      paused BOOLEAN NOT NULL DEFAULT FALSE,
      skipped_months TEXT,
      last_paid_month TEXT,
      current_value INTEGER,
      value_updated_at TEXT,
      created_at TEXT NOT NULL
    )
  `;
  await sql`ALTER TABLE investments ADD COLUMN IF NOT EXISTS current_value INTEGER`;
  await sql`ALTER TABLE investments ADD COLUMN IF NOT EXISTS value_updated_at TEXT`;
  await sql`ALTER TABLE investments ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Mutual Fund'`;
  await sql`ALTER TABLE investments ADD COLUMN IF NOT EXISTS start_month TEXT`;
  await sql`ALTER TABLE investments ADD COLUMN IF NOT EXISTS paused BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE investments ADD COLUMN IF NOT EXISTS skipped_months TEXT`;
  await sql`
    CREATE TABLE IF NOT EXISTS investment_logs (
      id TEXT PRIMARY KEY,
      investment_id TEXT NOT NULL,
      month TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      paid_at TEXT NOT NULL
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

export async function listServerInvestments(): Promise<Investment[]> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    const rows = (await sql`
      SELECT id, name, category, day_of_month, time, amount, start_month, paused, skipped_months, last_paid_month, current_value, value_updated_at, created_at
      FROM investments
      ORDER BY day_of_month ASC, time ASC, created_at ASC
    `) as InvestmentRow[];
    return rows.map(rowToInvestment);
  }

  const sqlite = await getSqliteDb();
  const rows = sqlite
    .prepare(
      "SELECT id, name, category, day_of_month, time, amount, start_month, paused, skipped_months, last_paid_month, current_value, value_updated_at, created_at FROM investments ORDER BY day_of_month ASC, time ASC, created_at ASC",
    )
    .all() as InvestmentRow[];
  return rows.map(rowToInvestment);
}

export async function upsertServerInvestment(inv: Investment): Promise<void> {
  const skippedJson = JSON.stringify(inv.skippedMonths ?? []);
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`
      INSERT INTO investments (id, name, category, day_of_month, time, amount, start_month, paused, skipped_months, last_paid_month, current_value, value_updated_at, created_at)
      VALUES (
        ${inv.id},
        ${inv.name},
        ${inv.category || "Mutual Fund"},
        ${inv.dayOfMonth},
        ${inv.time},
        ${inv.amount ?? null},
        ${inv.startMonth ?? null},
        ${Boolean(inv.paused)},
        ${skippedJson},
        ${inv.lastPaidMonth ?? null},
        ${inv.currentValue ?? null},
        ${inv.valueUpdatedAt ?? null},
        ${inv.createdAt}
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        category = EXCLUDED.category,
        day_of_month = EXCLUDED.day_of_month,
        time = EXCLUDED.time,
        amount = EXCLUDED.amount,
        start_month = COALESCE(EXCLUDED.start_month, investments.start_month),
        paused = EXCLUDED.paused,
        skipped_months = COALESCE(EXCLUDED.skipped_months, investments.skipped_months),
        last_paid_month = COALESCE(EXCLUDED.last_paid_month, investments.last_paid_month),
        current_value = COALESCE(EXCLUDED.current_value, investments.current_value),
        value_updated_at = COALESCE(EXCLUDED.value_updated_at, investments.value_updated_at)
    `;
    return;
  }

  const sqlite = await getSqliteDb();
  sqlite
    .prepare(`
      INSERT INTO investments (id, name, category, day_of_month, time, amount, start_month, paused, skipped_months, last_paid_month, current_value, value_updated_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        category = excluded.category,
        day_of_month = excluded.day_of_month,
        time = excluded.time,
        amount = excluded.amount,
        start_month = COALESCE(excluded.start_month, investments.start_month),
        paused = excluded.paused,
        skipped_months = COALESCE(excluded.skipped_months, investments.skipped_months),
        last_paid_month = COALESCE(excluded.last_paid_month, investments.last_paid_month),
        current_value = COALESCE(excluded.current_value, investments.current_value),
        value_updated_at = COALESCE(excluded.value_updated_at, investments.value_updated_at)
    `)
    .run(
      inv.id,
      inv.name,
      inv.category || "Mutual Fund",
      inv.dayOfMonth,
      inv.time,
      inv.amount ?? null,
      inv.startMonth ?? null,
      inv.paused ? 1 : 0,
      skippedJson,
      inv.lastPaidMonth ?? null,
      inv.currentValue ?? null,
      inv.valueUpdatedAt ?? null,
      inv.createdAt,
    );
}

/**
 * Automatically accrues due 1-month SIP installments idempotently up to `now`
 * and returns the latest investments & contribution logs.
 */
export async function syncServerAutoInvestments(
  now: Date,
): Promise<{ investments: Investment[]; logs: InvestmentLog[]; newlyAddedCount: number }> {
  const [investments, logs] = await Promise.all([
    listServerInvestments(),
    listServerInvestmentLogs(),
  ]);

  const pending = computePendingAutoInstallments(investments, logs, now);
  if (pending.length === 0) {
    return { investments, logs, newlyAddedCount: 0 };
  }

  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    for (const item of pending) {
      await sql`
        INSERT INTO investment_logs (id, investment_id, month, amount, note, paid_at)
        VALUES (${item.id}, ${item.investmentId}, ${item.month}, ${item.amount}, ${item.note ?? null}, ${item.paidAt})
        ON CONFLICT (id) DO NOTHING
      `;
      await sql`
        UPDATE investments
        SET last_paid_month = ${item.month}
        WHERE id = ${item.investmentId}
          AND (last_paid_month IS NULL OR last_paid_month < ${item.month})
      `;
    }
  } else {
    const sqlite = await getSqliteDb();
    const insertLog = sqlite.prepare(
      "INSERT OR IGNORE INTO investment_logs (id, investment_id, month, amount, note, paid_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const updateInv = sqlite.prepare(
      "UPDATE investments SET last_paid_month = ? WHERE id = ? AND (last_paid_month IS NULL OR last_paid_month < ?)",
    );
    for (const item of pending) {
      insertLog.run(
        item.id,
        item.investmentId,
        item.month,
        item.amount,
        item.note ?? null,
        item.paidAt,
      );
      updateInv.run(item.month, item.investmentId, item.month);
    }
  }

  const [freshInvestments, freshLogs] = await Promise.all([
    listServerInvestments(),
    listServerInvestmentLogs(),
  ]);
  return {
    investments: freshInvestments,
    logs: freshLogs,
    newlyAddedCount: pending.length,
  };
}

export async function toggleServerInvestmentPaused(
  id: string,
  paused: boolean,
): Promise<void> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`UPDATE investments SET paused = ${paused} WHERE id = ${id}`;
    return;
  }

  const sqlite = await getSqliteDb();
  sqlite.prepare("UPDATE investments SET paused = ? WHERE id = ?").run(paused ? 1 : 0, id);
}

export async function toggleServerInvestmentSkipMonth(
  id: string,
  month: string,
  skip: boolean,
): Promise<void> {
  const list = await listServerInvestments();
  const target = list.find((inv) => inv.id === id);
  if (!target) return;

  const nextSet = new Set(target.skippedMonths ?? []);
  if (skip) nextSet.add(month);
  else nextSet.delete(month);
  const nextJson = JSON.stringify([...nextSet].sort());

  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`UPDATE investments SET skipped_months = ${nextJson} WHERE id = ${id}`;
    if (skip) {
      await sql`
        DELETE FROM investment_logs
        WHERE investment_id = ${id} AND month = ${month}
      `;
      const latestRows = (await sql`
        SELECT month FROM investment_logs
        WHERE investment_id = ${id}
        ORDER BY month DESC, paid_at DESC
        LIMIT 1
      `) as Array<{ month: string }>;
      await sql`
        UPDATE investments
        SET last_paid_month = ${latestRows[0]?.month ?? null}
        WHERE id = ${id}
      `;
    }
    return;
  }

  const sqlite = await getSqliteDb();
  sqlite.prepare("UPDATE investments SET skipped_months = ? WHERE id = ?").run(nextJson, id);
  if (skip) {
    sqlite
      .prepare("DELETE FROM investment_logs WHERE investment_id = ? AND month = ?")
      .run(id, month);
    const latest = sqlite
      .prepare(
        "SELECT month FROM investment_logs WHERE investment_id = ? ORDER BY month DESC, paid_at DESC LIMIT 1",
      )
      .get(id) as { month: string } | undefined;
    sqlite
      .prepare("UPDATE investments SET last_paid_month = ? WHERE id = ?")
      .run(latest?.month ?? null, id);
  }
}

export async function markServerInvestmentPaid(
  id: string,
  lastPaidMonth: string | null,
  monthForUndo?: string | null,
): Promise<void> {
  const pgUrl = getPostgresUrl();
  const nowIso = new Date().toISOString();

  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);

    if (lastPaidMonth) {
      const existingLogs = (await sql`
        SELECT id FROM investment_logs
        WHERE investment_id = ${id} AND month = ${lastPaidMonth}
        LIMIT 1
      `) as Array<{ id: string }>;

      if (existingLogs.length === 0) {
        const invRows = (await sql`
          SELECT amount FROM investments WHERE id = ${id} LIMIT 1
        `) as Array<{ amount: number | null }>;
        const logAmount = Math.max(0, Number(invRows[0]?.amount ?? 0));
        const logId = globalThis.crypto?.randomUUID?.() ?? `log_${Date.now()}`;
        await sql`
          INSERT INTO investment_logs (id, investment_id, month, amount, note, paid_at)
          VALUES (${logId}, ${id}, ${lastPaidMonth}, ${logAmount}, ${"Monthly SIP"}, ${nowIso})
        `;
      }

      await sql`
        UPDATE investments
        SET last_paid_month = ${lastPaidMonth}
        WHERE id = ${id}
      `;
    } else {
      if (monthForUndo) {
        await sql`
          DELETE FROM investment_logs
          WHERE investment_id = ${id} AND month = ${monthForUndo}
        `;
      }
      const latestRows = (await sql`
        SELECT month FROM investment_logs
        WHERE investment_id = ${id}
        ORDER BY month DESC, paid_at DESC
        LIMIT 1
      `) as Array<{ month: string }>;
      const fallbackMonth = latestRows[0]?.month ?? null;
      await sql`
        UPDATE investments
        SET last_paid_month = ${fallbackMonth}
        WHERE id = ${id}
      `;
    }
    return;
  }

  const sqlite = await getSqliteDb();
  if (lastPaidMonth) {
    const existingLog = sqlite
      .prepare("SELECT id FROM investment_logs WHERE investment_id = ? AND month = ? LIMIT 1")
      .get(id, lastPaidMonth) as { id: string } | undefined;
    if (!existingLog) {
      const invRow = sqlite
        .prepare("SELECT amount FROM investments WHERE id = ? LIMIT 1")
        .get(id) as { amount: number | null } | undefined;
      const logAmount = Math.max(0, Number(invRow?.amount ?? 0));
      const logId = globalThis.crypto?.randomUUID?.() ?? `log_${Date.now()}`;
      sqlite
        .prepare(
          "INSERT INTO investment_logs (id, investment_id, month, amount, note, paid_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(logId, id, lastPaidMonth, logAmount, "Monthly SIP", nowIso);
    }
    sqlite
      .prepare("UPDATE investments SET last_paid_month = ? WHERE id = ?")
      .run(lastPaidMonth, id);
  } else {
    if (monthForUndo) {
      sqlite
        .prepare("DELETE FROM investment_logs WHERE investment_id = ? AND month = ?")
        .run(id, monthForUndo);
    }
    const latestRow = sqlite
      .prepare(
        "SELECT month FROM investment_logs WHERE investment_id = ? ORDER BY month DESC, paid_at DESC LIMIT 1",
      )
      .get(id) as { month: string } | undefined;
    sqlite
      .prepare("UPDATE investments SET last_paid_month = ? WHERE id = ?")
      .run(latestRow?.month ?? null, id);
  }
}

export async function updateServerInvestmentValue(
  id: string,
  currentValue: number | null,
): Promise<void> {
  const updatedAt = currentValue !== null ? new Date().toISOString() : null;
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`
      UPDATE investments
      SET current_value = ${currentValue}, value_updated_at = ${updatedAt}
      WHERE id = ${id}
    `;
    return;
  }

  const sqlite = await getSqliteDb();
  sqlite
    .prepare("UPDATE investments SET current_value = ?, value_updated_at = ? WHERE id = ?")
    .run(currentValue, updatedAt, id);
}

export async function listServerInvestmentLogs(): Promise<InvestmentLog[]> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    const rows = (await sql`
      SELECT id, investment_id, month, amount, note, paid_at
      FROM investment_logs
      ORDER BY paid_at DESC, month DESC
      LIMIT 100
    `) as InvestmentLogRow[];
    return rows.map(rowToInvestmentLog);
  }

  const sqlite = await getSqliteDb();
  const rows = sqlite
    .prepare(
      "SELECT id, investment_id, month, amount, note, paid_at FROM investment_logs ORDER BY paid_at DESC, month DESC LIMIT 100",
    )
    .all() as InvestmentLogRow[];
  return rows.map(rowToInvestmentLog);
}

export async function addServerInvestmentLog(log: InvestmentLog): Promise<void> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`
      INSERT INTO investment_logs (id, investment_id, month, amount, note, paid_at)
      VALUES (${log.id}, ${log.investmentId}, ${log.month}, ${log.amount}, ${log.note ?? null}, ${log.paidAt})
    `;
    await sql`
      UPDATE investments
      SET last_paid_month = ${log.month}
      WHERE id = ${log.investmentId}
        AND (last_paid_month IS NULL OR last_paid_month < ${log.month})
    `;
    return;
  }

  const sqlite = await getSqliteDb();
  sqlite
    .prepare(
      "INSERT INTO investment_logs (id, investment_id, month, amount, note, paid_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(log.id, log.investmentId, log.month, log.amount, log.note ?? null, log.paidAt);
  sqlite
    .prepare(
      "UPDATE investments SET last_paid_month = ? WHERE id = ? AND (last_paid_month IS NULL OR last_paid_month < ?)",
    )
    .run(log.month, log.investmentId, log.month);
}

export async function deleteServerInvestmentLog(logId: string): Promise<void> {
  const isAuto = logId.startsWith("auto:");
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    const targetRows = (await sql`
      SELECT investment_id, month FROM investment_logs WHERE id = ${logId} LIMIT 1
    `) as Array<{ investment_id: string; month: string }>;
    const invId = targetRows[0]?.investment_id;
    const month = targetRows[0]?.month;
    await sql`DELETE FROM investment_logs WHERE id = ${logId}`;
    if (invId) {
      if (isAuto && month) {
        await toggleServerInvestmentSkipMonth(invId, month, true);
      } else {
        const latestRows = (await sql`
          SELECT month FROM investment_logs
          WHERE investment_id = ${invId}
          ORDER BY month DESC, paid_at DESC
          LIMIT 1
        `) as Array<{ month: string }>;
        await sql`
          UPDATE investments
          SET last_paid_month = ${latestRows[0]?.month ?? null}
          WHERE id = ${invId}
        `;
      }
    }
    return;
  }

  const sqlite = await getSqliteDb();
  const target = sqlite
    .prepare("SELECT investment_id, month FROM investment_logs WHERE id = ? LIMIT 1")
    .get(logId) as { investment_id: string; month: string } | undefined;
  sqlite.prepare("DELETE FROM investment_logs WHERE id = ?").run(logId);
  if (target?.investment_id) {
    if (isAuto && target.month) {
      await toggleServerInvestmentSkipMonth(target.investment_id, target.month, true);
    } else {
      const latest = sqlite
        .prepare(
          "SELECT month FROM investment_logs WHERE investment_id = ? ORDER BY month DESC, paid_at DESC LIMIT 1",
        )
        .get(target.investment_id) as { month: string } | undefined;
      sqlite
        .prepare("UPDATE investments SET last_paid_month = ? WHERE id = ?")
        .run(latest?.month ?? null, target.investment_id);
    }
  }
}

export async function deleteServerInvestment(id: string): Promise<void> {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    const sql = neon(pgUrl);
    await ensurePgTable(sql);
    await sql`DELETE FROM investment_logs WHERE investment_id = ${id}`;
    await sql`DELETE FROM investments WHERE id = ${id}`;
    return;
  }

  const sqlite = await getSqliteDb();
  sqlite.prepare("DELETE FROM investment_logs WHERE investment_id = ?").run(id);
  sqlite.prepare("DELETE FROM investments WHERE id = ?").run(id);
}
