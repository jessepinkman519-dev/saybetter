import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRedisStore } from '../server/redis-store.mjs';

const dbPath = (process.env.SAYBETTER_DB_PATH || '').trim() || path.resolve('data/saybetter.sqlite');
const redisUrl = (process.env.REDIS_URL || '').trim();

function printReport(entries) {
  if (entries.length === 0) {
    console.log('No feedback has been saved yet.');
    return;
  }

  const yes = entries.filter((entry) => entry.helpful).length;
  const no = entries.length - yes;
  console.log(`Better ask feedback: ${yes} helpful, ${no} not quite (${yes + no} votes)`);

  const sources = new Map();
  for (const entry of entries) {
    const counts = sources.get(entry.source) || { yes: 0, no: 0 };
    if (entry.helpful) counts.yes += 1;
    else counts.no += 1;
    sources.set(entry.source, counts);
  }
  for (const [source, counts] of sources) {
    console.log(`  ${source}: ${counts.yes} helpful, ${counts.no} not quite`);
  }

  const notes = entries
    .filter((entry) => entry.note)
    .sort((a, b) => b.id - a.id)
    .slice(0, 15);
  if (notes.length === 0) {
    console.log('No written notes yet.');
    return;
  }
  console.log('\nLatest notes:');
  for (const row of notes) {
    console.log(`- [${String(row.created_at).slice(0, 10)}] ${row.helpful ? 'helpful' : 'not quite'} (${row.source}): ${row.note}`);
  }
}

function readSqliteFeedback() {
  if (!fs.existsSync(dbPath)) return [];
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const hasTable = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'feedback'").get();
    if (!hasTable) return [];
    return db
      .prepare('SELECT id, created_at, helpful, note, source, target, category FROM feedback ORDER BY id')
      .all()
      .map((row) => ({
        ...row,
        id: Number(row.id),
        helpful: Number(row.helpful) === 1,
      }));
  } finally {
    db.close();
  }
}

async function main() {
  if (redisUrl) {
    const store = await createRedisStore(redisUrl);
    try {
      printReport(await store.listFeedback());
    } finally {
      await store.close();
    }
    return;
  }
  printReport(readSqliteFeedback());
}

main().catch((error) => {
  console.error(`Could not read feedback: ${error?.message || error}`);
  process.exit(1);
});
