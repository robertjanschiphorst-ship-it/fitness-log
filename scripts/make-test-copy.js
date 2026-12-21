/**
 * Copies the live database into a local file (local-test.db) for safe testing.
 * Reads from the live database only; never writes to it.
 *
 *   node --env-file=.env.local scripts/make-test-copy.js
 *
 * Then run the app against the copy:
 *   TURSO_DATABASE_URL=file:local-test.db npm run dev
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { createClient } = require("@libsql/client");
const fs = require("fs");
const path = require("path");

async function main() {
  const live = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
  const file = path.join(__dirname, "..", "local-test.db");
  for (const f of [file, file + "-wal", file + "-shm"]) if (fs.existsSync(f)) fs.rmSync(f);
  const local = createClient({ url: "file:" + file });

  const objs = (await live.execute(
    "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type = 'index'"
  )).rows;
  for (const o of objs) await local.execute(o.sql);

  await local.execute("PRAGMA foreign_keys = OFF");
  for (const o of objs.filter((x) => x.type === "table")) {
    const res = await live.execute(`SELECT * FROM "${o.name}"`);
    if (!res.rows.length) continue;
    const cols = res.columns.map((c) => `"${c}"`).join(",");
    const qs = res.columns.map(() => "?").join(",");
    await local.batch(
      res.rows.map((r) => ({ sql: `INSERT INTO "${o.name}" (${cols}) VALUES (${qs})`, args: res.columns.map((c) => r[c]) })),
      "write"
    );
    console.log(`${o.name}: ${res.rows.length}`);
  }
  console.log("Test copy written to", file);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
