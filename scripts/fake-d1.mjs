// The small part of Cloudflare's D1 API the Worker uses, on Node's SQLite, with every migration applied.
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const folder = new URL('../migrations/', import.meta.url);

export function fakeD1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(folder).sort()) db.exec(readFileSync(new URL(f, folder), 'utf8'));
  const exec = (numbered, values) => {
    // D1 accepts ?1, ?2 in any order and more than once. Node's SQLite wants plain ? in order.
    const args = [];
    const sql = numbered.replace(/\?(\d+)/g, (_, n) => {
      args.push(values[n - 1]);
      return '?';
    });
    const s = db.prepare(sql);
    if (s.columns().length) return { results: s.all(...args).map((r) => ({ ...r })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(s.run(...args).changes) } };
  };
  const prepare = (sql) => ({ bind: (...args) => ({ all: async () => exec(sql, args), run: async () => exec(sql, args), now: () => exec(sql, args) }) });
  return { db, DB: { prepare, batch: async (list) => list.map((s) => s.now()) }, all: (table) => db.prepare(`SELECT * FROM ${table}`).all().map((r) => ({ ...r })) };
}
