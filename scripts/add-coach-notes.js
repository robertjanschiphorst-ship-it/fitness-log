/**
 * Adds the CoachNote and CoachSuggestion tables and saves advice for the next workout. Touches no existing table.
 * A new note for an exercise replaces the previous one.
 *   node --env-file=.env.local scripts/add-coach-notes.js <email> [notes.json]
 * notes.json: [{ "exercise", "weightKg", "maxWeightKg", "reps", "maxRpe", "note" }]
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { createClient } = require("@libsql/client");
const { randomUUID } = require("crypto");
const fs = require("fs");

(async () => {
  const [email, file] = process.argv.slice(2);
  if (!email) throw new Error("Usage: add-coach-notes.js <email> [notes.json]");
  const url = process.env.TURSO_DATABASE_URL;
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  console.log(`Database: ${url.startsWith("file:") ? "local test copy" : "LIVE"}`);
  await db.batch([
    `CREATE TABLE IF NOT EXISTS "CoachNote" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "userId" TEXT NOT NULL,
      "exerciseId" TEXT NOT NULL,
      "weightKg" REAL NOT NULL,
      "maxWeightKg" REAL NOT NULL,
      "reps" INTEGER NOT NULL,
      "maxRpe" INTEGER NOT NULL,
      "note" TEXT NOT NULL,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "CoachNote_userId_exerciseId_key" ON "CoachNote"("userId", "exerciseId")`,
    `CREATE TABLE IF NOT EXISTS "CoachSuggestion" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "userId" TEXT NOT NULL,
      "exerciseId" TEXT NOT NULL,
      "weightKg" REAL NOT NULL,
      "maxWeightKg" REAL NOT NULL,
      "reps" INTEGER NOT NULL,
      "maxRpe" INTEGER NOT NULL,
      "note" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'pending',
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "CoachSuggestion_userId_exerciseId_key" ON "CoachSuggestion"("userId", "exerciseId")`,
  ], "write");
  if (!file) return;
  const now = new Date().toISOString().replace("Z", "+00:00");
  const writes = [];
  for (const n of JSON.parse(fs.readFileSync(file, "utf8"))) {
    const ex = (await db.execute({ sql: `SELECT "id" FROM "Exercise" WHERE "name" = ?`, args: [n.exercise] })).rows[0];
    if (!ex) throw new Error(`Unknown exercise: ${n.exercise}`);
    if (!(n.weightKg >= 0 && n.maxWeightKg >= n.weightKg && n.reps > 0 && n.maxRpe >= 5 && n.maxRpe <= 10 && n.note)) throw new Error(`Bad note: ${n.exercise}`);
    writes.push({
      sql: `INSERT INTO "CoachNote" ("id","userId","exerciseId","weightKg","maxWeightKg","reps","maxRpe","note","createdAt") VALUES (?,?,?,?,?,?,?,?,?)
            ON CONFLICT("userId","exerciseId") DO UPDATE SET "weightKg"=excluded."weightKg","maxWeightKg"=excluded."maxWeightKg","reps"=excluded."reps","maxRpe"=excluded."maxRpe","note"=excluded."note","createdAt"=excluded."createdAt"`,
      args: [randomUUID(), email, ex.id, n.weightKg, n.maxWeightKg, n.reps, n.maxRpe, n.note, now],
    });
  }
  await db.batch(writes, "write");
  console.log(`Saved ${writes.length} notes.`);
})().catch((e) => { console.error(e.message); process.exit(1); });
