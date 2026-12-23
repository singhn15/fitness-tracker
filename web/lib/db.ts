import "server-only";
import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export const ROOT = path.resolve(/* turbopackIgnore: true */ process.cwd(), "..");
export const DB_PATH = process.env.FITNESS_DB ?? path.join(ROOT, "data", "fitness.db");

/** Read-only by design: only the Python side writes. Opening per query costs well under 1 ms. */
export function all<T>(sql: string, ...params: SQLInputValue[]): T[] {
  const db = new DatabaseSync(DB_PATH, { readOnly: true, timeout: 5000 });
  try {
    // Rows have a null prototype, which React refuses to pass to client components.
    return db.prepare(sql).all(...params).map((row) => ({ ...row })) as T[];
  } finally {
    db.close();
  }
}

export function one<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
  return all<T>(sql, ...params)[0];
}

export function hasData(): boolean {
  if (!existsSync(/* turbopackIgnore: true */ DB_PATH)) return false;
  return !!one("SELECT 1 FROM sqlite_master WHERE name = 'daily'") && !!one("SELECT 1 FROM daily");
}
