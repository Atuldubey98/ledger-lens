import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const dbCache = new Map<string, Database.Database>();

export function resolveDbPath(configuredPath: string): string {
  return path.isAbsolute(configuredPath)
    ? configuredPath
    : path.resolve(process.cwd(), configuredPath);
}

export function getReadOnlyDb(configuredPath: string): Database.Database {
  const fullPath = resolveDbPath(configuredPath);
  const existing = dbCache.get(fullPath);
  if (existing && existing.open) {
    return existing;
  }

  if (!fs.existsSync(fullPath)) {
    throw new Error(`Database file not found at ${fullPath}. Run "npm run seed" first.`);
  }

  const db = new Database(fullPath, { readonly: true, fileMustExist: true });
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  dbCache.set(fullPath, db);
  return db;
}

export function closeAllDbs(): void {
  for (const db of dbCache.values()) {
    if (db.open) {
      db.close();
    }
  }
  dbCache.clear();
}
