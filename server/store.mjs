import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DAY_MS = 24 * 60 * 60 * 1000;

// The UTC day used for daily caps, plus the seconds until the next one starts.
export function dailyWindow(now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  const nextDay = Date.parse(`${day}T00:00:00.000Z`) + DAY_MS;
  return { day, retryAfterSeconds: Math.max(1, Math.ceil((nextDay - now) / 1000)) };
}

// Small SQLite store so daily limits and feedback survive restarts.
export function createStore(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 3000;');
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_usage (
      name TEXT NOT NULL,
      day TEXT NOT NULL,
      used INTEGER NOT NULL,
      PRIMARY KEY (name, day)
    );
    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      helpful INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'builtin',
      target TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT ''
    );
  `);

  const selectUsage = db.prepare('SELECT used FROM daily_usage WHERE name = ? AND day = ?');
  const upsertUsage = db.prepare(
    `INSERT INTO daily_usage (name, day, used) VALUES (?, ?, ?)
     ON CONFLICT(name, day) DO UPDATE SET used = used + excluded.used`,
  );
  const insertFeedback = db.prepare(
    'INSERT INTO feedback (created_at, helpful, note, source, target, category) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const setFeedbackNote = db.prepare('UPDATE feedback SET note = ? WHERE id = ?');
  const selectFeedback = db.prepare(
    'SELECT id, created_at, helpful, note, source, target, category FROM feedback ORDER BY id',
  );

  return {
    kind: 'sqlite',

    isHealthy() {
      return true;
    },

    takeDaily(name, limit, amount, now = Date.now()) {
      const { day, retryAfterSeconds } = dailyWindow(now);

      db.exec('BEGIN IMMEDIATE');
      try {
        const row = selectUsage.get(name, day);
        const used = Number(row?.used ?? 0);
        if (used + amount > limit) {
          db.exec('COMMIT');
          return { allowed: false, retryAfterSeconds };
        }
        upsertUsage.run(name, day, amount);
        db.exec('COMMIT');
        return { allowed: true };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    addFeedback({ helpful, note = '', source = 'builtin', target = '', category = '' }) {
      const result = insertFeedback.run(new Date().toISOString(), helpful ? 1 : 0, note, source, target, category);
      return Number(result.lastInsertRowid);
    },

    updateFeedbackNote(id, note) {
      return setFeedbackNote.run(note, id).changes > 0;
    },

    listFeedback() {
      return selectFeedback.all().map((row) => ({
        ...row,
        id: Number(row.id),
        helpful: Number(row.helpful) === 1,
      }));
    },

    close() {
      db.close();
    },
  };
}
