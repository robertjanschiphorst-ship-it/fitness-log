/**
 * Exports lifting summaries for the Training hub dashboard (read-only).
 *   node --env-file=.env.local scripts/hub-export.js <user email> <out dir>
 * Writes:
 *   strength-workouts.json  one row per workout: date, title, sets, volume_kg, minutes
 *   strength-lifts.json     best estimated 1-rep max (Epley) per month for the main lifts
 * Each file is {rows, meta}; meta carries this script so the numbers can be checked.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { createClient } = require("@libsql/client");
const fs = require("fs");
const path = require("path");

const LIFTS = ["Bench Press", "Dumbbell Bench Press", "Back Squat", "Romanian Deadlift"];

async function main() {
  const [userId, outDir] = process.argv.slice(2);
  if (!userId || !outDir) throw new Error("Usage: hub-export.js <user email> <out dir>");
  const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });

  const workouts = (await db.execute({
    sql: `SELECT s.id, substr(s.startedAt, 1, 10) AS date, s.startedAt, s.finishedAt, t.name AS template,
                 COUNT(st.id) AS sets, COALESCE(SUM(st.reps * st.weightKg), 0) AS volume
          FROM WorkoutSession s
          LEFT JOIN WorkoutTemplate t ON t.id = s.templateId
          LEFT JOIN SessionExercise se ON se.sessionId = s.id
          LEFT JOIN "Set" st ON st.sessionExerciseId = se.id
          WHERE s.userId = ?
          GROUP BY s.id ORDER BY s.startedAt`,
    args: [userId],
  })).rows;

  const names = (await db.execute({
    sql: `SELECT se.sessionId AS id, COALESCE(se.exerciseName, e.name) AS name
          FROM SessionExercise se JOIN Exercise e ON e.id = se.exerciseId
          JOIN WorkoutSession s ON s.id = se.sessionId
          WHERE s.userId = ? ORDER BY se.sessionId, se.sortOrder`,
    args: [userId],
  })).rows;
  const bySession = new Map();
  for (const r of names) {
    if (!bySession.has(r.id)) bySession.set(r.id, []);
    bySession.get(r.id).push(r.name);
  }

  const workoutRows = workouts
    .filter((w) => Number(w.sets) > 0)
    .map((w) => {
      const ex = bySession.get(w.id) ?? [];
      const title = w.template ?? (ex.length > 2 ? `${ex.slice(0, 2).join(", ")} +${ex.length - 2}` : ex.join(", "));
      const mins = w.finishedAt ? Math.round((new Date(w.finishedAt) - new Date(w.startedAt)) / 60000) : 0;
      return { date: w.date, title, sets: Number(w.sets), volume_kg: Math.round(Number(w.volume)), minutes: mins > 0 && mins < 300 ? mins : null };
    });

  const liftSets = (await db.execute({
    sql: `SELECT substr(s.startedAt, 1, 7) AS month, COALESCE(se.exerciseName, e.name) AS lift, st.weightKg AS kg, st.reps AS reps
          FROM "Set" st JOIN SessionExercise se ON se.id = st.sessionExerciseId
          JOIN Exercise e ON e.id = se.exerciseId JOIN WorkoutSession s ON s.id = se.sessionId
          WHERE s.userId = ? AND e.name IN (${LIFTS.map(() => "?").join(",")}) AND st.reps BETWEEN 1 AND 12 AND st.weightKg > 0`,
    args: [userId, ...LIFTS],
  })).rows;
  const best = new Map();
  for (const s of liftSets) {
    const e1rm = Number(s.kg) * (1 + Number(s.reps) / 30); // Epley estimate
    const key = `${s.month}|${s.lift}`;
    if (!best.has(key) || e1rm > best.get(key)) best.set(key, e1rm);
  }
  const liftRows = [...best.entries()]
    .map(([k, v]) => { const [month, lift] = k.split("|"); return { month, lift, e1rm_kg: Math.round(v * 10) / 10 }; })
    .sort((a, b) => a.month.localeCompare(b.month) || a.lift.localeCompare(b.lift));

  const code = fs.readFileSync(__filename, "utf8");
  const meta = (input) => [
    { label: "hub-export.js", value: code, type: "code", lang: "javascript" },
    { label: "Input", value: input },
  ];
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "strength-workouts.json"), JSON.stringify({ rows: workoutRows, meta: meta("Fitness Log app database: every workout with at least one set") }));
  fs.writeFileSync(path.join(outDir, "strength-lifts.json"), JSON.stringify({ rows: liftRows, meta: meta(`Fitness Log app database: sets of 1–12 reps for ${LIFTS.join(", ")}`) }));
  console.log(`workouts: ${workoutRows.length} (${workoutRows[0]?.date} → ${workoutRows.at(-1)?.date}) · lift-months: ${liftRows.length}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
