/**
 * Adds the BodyEntry table (weigh-ins) and imports a history file into it. Additive: touches no
 * existing table, never overwrites a day that is already there, safe to re-run.
 *   node --env-file=.env.local scripts/add-weigh-ins.js <email> [weighins.json]
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { createClient } = require("@libsql/client");
const { randomUUID } = require("crypto");
const fs = require("fs");

(async () => {
  const [email, file] = process.argv.slice(2);
  if (!email) throw new Error("Usage: add-weigh-ins.js <email> [weighins.json]");
  const url = process.env.TURSO_DATABASE_URL;
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  console.log(`Database: ${url.startsWith("file:") ? "local test copy" : "LIVE"}`);
  await db.batch([
    `CREATE TABLE IF NOT EXISTS "BodyEntry" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "userId" TEXT NOT NULL,
      "date" TEXT NOT NULL,
      "weightKg" REAL NOT NULL,
      "bodyFatPct" REAL,
      "source" TEXT NOT NULL DEFAULT '',
      "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "BodyEntry_userId_date_key" ON "BodyEntry"("userId", "date")`,
  ], "write");
  if (file) {
    const rows = JSON.parse(fs.readFileSync(file, "utf8")).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.weight_kg > 0);
    const now = new Date().toISOString().replace("Z", "+00:00");
    const res = await db.batch(rows.map((r) => ({
      sql: `INSERT INTO "BodyEntry" ("id","userId","date","weightKg","bodyFatPct","source","updatedAt") VALUES (?,?,?,?,?,?,?)
            ON CONFLICT("userId","date") DO NOTHING`,
      args: [randomUUID(), email, r.date, r.weight_kg, r.bodyfat_pct ?? null, "import", now],
    })), "write");
    console.log(`Imported ${res.reduce((n, r) => n + r.rowsAffected, 0)} of ${rows.length} weigh-ins.`);
  }
  console.log("Total:", (await db.execute(`SELECT count(*) AS n FROM "BodyEntry"`)).rows[0].n);
})().catch((e) => { console.error(e.message); process.exit(1); });
