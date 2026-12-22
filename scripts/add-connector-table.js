/**
 * Adds the ConnectorToken table (Claude connector). Additive: touches no existing table, safe to re-run.
 *   node --env-file=.env.local scripts/add-connector-table.js
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { createClient } = require("@libsql/client");

(async () => {
  const url = process.env.TURSO_DATABASE_URL;
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  console.log(`Database: ${url.startsWith("file:") ? "local test copy" : "LIVE"}`);
  await db.batch([
    `CREATE TABLE IF NOT EXISTS "ConnectorToken" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "hash" TEXT NOT NULL,
      "kind" TEXT NOT NULL,
      "grantId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "clientId" TEXT NOT NULL,
      "resource" TEXT NOT NULL,
      "codeChallenge" TEXT,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "expiresAt" DATETIME NOT NULL,
      "usedAt" DATETIME
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "ConnectorToken_hash_key" ON "ConnectorToken"("hash")`,
    `CREATE INDEX IF NOT EXISTS "ConnectorToken_grantId_idx" ON "ConnectorToken"("grantId")`,
    `CREATE INDEX IF NOT EXISTS "ConnectorToken_userId_idx" ON "ConnectorToken"("userId")`,
  ], "write");
  console.log("ConnectorToken table ready.");
})().catch((e) => { console.error(e.message); process.exit(1); });
