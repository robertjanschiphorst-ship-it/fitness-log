/**
 * Adds the WorkoutIdea table: complete workouts Claude proposes. Touches no existing table; safe to run twice.
 *   node --env-file=.env.local scripts/add-workout-ideas.js
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { createClient } = require("@libsql/client");

(async () => {
  const url = process.env.TURSO_DATABASE_URL;
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  console.log(`Database: ${url.startsWith("file:") ? "local test copy" : "LIVE"}`);
  await db.batch([
    `CREATE TABLE IF NOT EXISTS "WorkoutIdea" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "userId" TEXT NOT NULL,
      "title" TEXT NOT NULL,
      "why" TEXT NOT NULL,
      "minutes" INTEGER NOT NULL,
      "exercises" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'pending',
      "templateId" TEXT,
      "sessionId" TEXT,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE INDEX IF NOT EXISTS "WorkoutIdea_userId_status_idx" ON "WorkoutIdea"("userId", "status")`,
  ], "write");
  console.log(`WorkoutIdea ready: ${(await db.execute(`SELECT count(*) AS n FROM "WorkoutIdea"`)).rows[0].n} workouts`);
})();
