/**
 * Adds the exercises in prisma/exercise-library.txt to the database.
 * Only ADDS: existing exercises, workouts and sets are never changed or removed.
 * Safe to run more than once (exercises that already exist are skipped).
 *
 *   Test copy:  TURSO_DATABASE_URL=file:local-test.db node scripts/import-exercise-library.js
 *   Live:       node --env-file=.env.local scripts/import-exercise-library.js
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { createClient } = require("@libsql/client");
const { randomBytes } = require("crypto");
const fs = require("fs");
const path = require("path");

const id = () => "c" + Date.now().toString(36) + randomBytes(8).toString("hex");

async function main() {
  const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
  console.log("Database:", process.env.TURSO_DATABASE_URL.startsWith("file:") ? "local test copy" : "LIVE");

  const groups = Object.fromEntries(
    (await db.execute("SELECT id, name FROM MuscleGroup")).rows.map((r) => [r.name, r.id])
  );
  const existing = Object.fromEntries(
    (await db.execute("SELECT id, name FROM Exercise")).rows.map((r) => [String(r.name).toLowerCase(), r.id])
  );
  const links = new Set(
    (await db.execute("SELECT exerciseId, muscleGroupId FROM ExerciseMuscleGroup")).rows.map((r) => r.exerciseId + "|" + r.muscleGroupId)
  );

  const stmts = [];
  let added = 0, skipped = 0, linked = 0;
  const linkMuscles = (exerciseId, muscles) => {
    for (const m of muscles) {
      const gid = groups[m];
      if (!gid) throw new Error("Unknown muscle group: " + m);
      if (links.has(exerciseId + "|" + gid)) continue;
      links.add(exerciseId + "|" + gid);
      stmts.push({ sql: "INSERT INTO ExerciseMuscleGroup (exerciseId, muscleGroupId) VALUES (?, ?)", args: [exerciseId, gid] });
      linked++;
    }
  };

  const lines = fs.readFileSync(path.join(__dirname, "..", "prisma", "exercise-library.txt"), "utf8").split("\n");
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("!")) {
      const [name, muscles] = line.slice(1).split("|").map((x) => x.trim());
      const exId = existing[name.toLowerCase()];
      if (exId) linkMuscles(exId, muscles.split(";").map((m) => m.trim()));
      continue;
    }
    const [name, equipment, pattern, compound, lower, muscles] = line.split("|").map((x) => x.trim());
    if (existing[name.toLowerCase()]) { skipped++; continue; }
    const exId = id();
    existing[name.toLowerCase()] = exId;
    stmts.push({
      sql: "INSERT INTO Exercise (id, name, equipment, movementPattern, isLowerBody, isCompound, isGlobal) VALUES (?, ?, ?, ?, ?, ?, 1)",
      args: [exId, name, equipment, pattern, Number(lower), Number(compound)],
    });
    linkMuscles(exId, muscles.split(";").map((m) => m.trim()));
    added++;
  }

  if (stmts.length) await db.batch(stmts, "write");
  const total = (await db.execute("SELECT COUNT(*) AS n FROM Exercise")).rows[0].n;
  console.log(`Added ${added} exercises (${skipped} already there), ${linked} muscle links. Library now: ${total}.`);
}

main().catch((e) => { console.error("Import failed:", e.message); process.exit(1); });
