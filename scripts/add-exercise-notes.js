/**
 * Adds the "note" column to SessionExercise (empty for everything logged so far). Changes nothing else; safe to run twice.
 *   node --env-file=.env.local scripts/add-exercise-notes.js
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { createClient } = require("@libsql/client");

(async () => {
  const url = process.env.TURSO_DATABASE_URL;
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  console.log(`Database: ${url.startsWith("file:") ? "local test copy" : "LIVE"}`);
  const has = (await db.execute(`PRAGMA table_info("SessionExercise")`)).rows.some((c) => c.name === "note");
  if (!has) await db.execute(`ALTER TABLE "SessionExercise" ADD COLUMN "note" TEXT NOT NULL DEFAULT ''`);
  const n = (await db.execute(`SELECT count(*) AS n, sum("note" <> '') AS filled FROM "SessionExercise"`)).rows[0];
  console.log(`${has ? "Already there" : "Added"}: ${n.n} exercises, ${n.filled} with a note`);
})();
