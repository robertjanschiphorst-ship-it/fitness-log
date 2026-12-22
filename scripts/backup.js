/**
 * Backup: dumps the whole Turso database to a dated folder.
 *
 *   npm run backup                 → ./backups/YYYY-MM-DD_HHMM/
 *   npm run backup -- ~/Dropbox/fitness-backups   → custom parent folder
 *
 * Writes:
 *   workouts.csv      one row per logged set (date, workout, exercise, reps, kg, RPE)
 *                     — the human-friendly archive; opens in Excel / Numbers / Sheets
 *   tables/*.json     every table, raw, for a full restore
 *   tables/*.csv      every table, raw, as CSV
 *
 * Read-only: it never writes to the database.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, run outside Next.js */
const { createClient } = require("@libsql/client");
const fs = require("fs");
const path = require("path");
const os = require("os");

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url) {
  console.error("TURSO_DATABASE_URL is not set. Run via `npm run backup` (loads .env.local).");
  process.exit(1);
}

function csvCell(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(columns, rows) {
  const lines = [columns.map(csvCell).join(",")];
  for (const r of rows) lines.push(columns.map((c) => csvCell(r[c])).join(","));
  return lines.join("\n") + "\n";
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

async function main() {
  const db = createClient({ url, authToken });

  const parentArg = process.argv[2];
  const parent = parentArg
    ? path.resolve(parentArg.replace(/^~(?=$|\/)/, os.homedir()))
    : path.join(__dirname, "..", "backups");
  const outDir = path.join(parent, stamp());
  const tablesDir = path.join(outDir, "tables");
  fs.mkdirSync(tablesDir, { recursive: true });

  // 1. Every table, raw
  const tables = (
    await db.execute(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'ConnectorToken' ORDER BY name"
    )
  ).rows.map((r) => r.name);

  const counts = {};
  for (const t of tables) {
    const res = await db.execute(`SELECT * FROM "${t}"`);
    const rows = res.rows.map((r) => Object.fromEntries(res.columns.map((c) => [c, r[c]])));
    fs.writeFileSync(path.join(tablesDir, `${t}.json`), JSON.stringify(rows, null, 2));
    fs.writeFileSync(path.join(tablesDir, `${t}.csv`), toCsv(res.columns, rows));
    counts[t] = rows.length;
  }

  // 2. Flattened, human-friendly log of every set
  const flat = await db.execute(`
    SELECT
      ws.startedAt        AS startedAt,
      ws.finishedAt       AS finishedAt,
      COALESCE(wt.name, '') AS workout,
      se.sortOrder + 1    AS exerciseOrder,
      se.exerciseName     AS exercise,
      s.setNumber         AS setNumber,
      s.reps              AS reps,
      s.weightKg          AS weightKg,
      s.rpe               AS rpe,
      ws.volumeFeedback   AS volumeFeedback,
      ws.userId           AS userId,
      ws.id               AS sessionId
    FROM "Set" s
    JOIN SessionExercise se ON se.id = s.sessionExerciseId
    JOIN WorkoutSession ws  ON ws.id = se.sessionId
    LEFT JOIN WorkoutTemplate wt ON wt.id = ws.templateId
    ORDER BY ws.startedAt, se.sortOrder, s.setNumber
  `);
  const flatRows = flat.rows.map((r) => ({
    ...Object.fromEntries(flat.columns.map((c) => [c, r[c]])),
    date: String(r.startedAt).slice(0, 10),
  }));
  const flatCols = ["date", ...flat.columns];
  fs.writeFileSync(path.join(outDir, "workouts.csv"), toCsv(flatCols, flatRows));

  // 3. Exercise reference: which muscles each exercise trains
  const ex = await db.execute(`
    SELECT e.name AS exercise, e.equipment, e.movementPattern, e.isCompound, e.isLowerBody,
           GROUP_CONCAT(mg.name, '; ') AS muscleGroups
    FROM Exercise e
    LEFT JOIN ExerciseMuscleGroup emg ON emg.exerciseId = e.id
    LEFT JOIN MuscleGroup mg ON mg.id = emg.muscleGroupId
    GROUP BY e.id ORDER BY e.name
  `);
  const exRows = ex.rows.map((r) => Object.fromEntries(ex.columns.map((c) => [c, r[c]])));
  fs.writeFileSync(path.join(outDir, "exercises.csv"), toCsv(ex.columns, exRows));

  fs.writeFileSync(
    path.join(outDir, "manifest.json"),
    JSON.stringify({ createdAt: new Date().toISOString(), tables: counts, workoutsCsvRows: flatRows.length }, null, 2)
  );

  // 4. Copy the readable files to a synced folder (Google Drive), always overwriting
  //    the same filenames so it holds the latest data for Claude to read.
  const copyDir = process.env.BACKUP_COPY_DIR;
  if (copyDir) {
    fs.mkdirSync(copyDir, { recursive: true });
    for (const f of ["workouts.csv", "exercises.csv"]) {
      fs.copyFileSync(path.join(outDir, f), path.join(copyDir, f));
    }
    const first = flatRows[0]?.date ?? "-";
    const last = flatRows[flatRows.length - 1]?.date ?? "-";
    fs.writeFileSync(
      path.join(copyDir, "README.txt"),
      [
        "Fitness Log — training data export (updated automatically)",
        `Last updated: ${new Date().toLocaleString("en-GB")}`,
        `Covers: ${first} to ${last} — ${counts.WorkoutSession ?? "?"} workouts, ${flatRows.length} sets`,
        "",
        "workouts.csv  — one row per logged set.",
        "  date / startedAt / finishedAt: when the workout happened (UTC)",
        "  workout: template name (e.g. Push Day); empty if none",
        "  exerciseOrder: position of the exercise in that workout",
        "  setNumber, reps, weightKg: the set itself (weight in kilograms)",
        "  rpe: Rate of Perceived Exertion, 1-10 (10 = nothing left in the tank)",
        "  volumeFeedback: how the workout's volume felt (TOO_LOW / JUST_RIGHT / TOO_HIGH)",
        "  sessionId: groups sets into one workout",
        "exercises.csv — each exercise with its equipment and the muscle groups it trains.",
        "",
      ].join("\n")
    );
    console.log(`Copied latest files to ${copyDir}`);
  }

  // 5. Keep only the 30 most recent dated backups in the local folder
  if (!parentArg) {
    const old = fs
      .readdirSync(parent)
      .filter((d) => /^\d{4}-\d{2}-\d{2}_\d{4}$/.test(d))
      .sort()
      .slice(0, -30);
    for (const d of old) fs.rmSync(path.join(parent, d), { recursive: true, force: true });
  }

  console.log(`Backup written to ${outDir}`);
  console.log(`  workouts.csv: ${flatRows.length} sets`);
  for (const [t, n] of Object.entries(counts)) console.log(`  ${t}: ${n} rows`);
}

main().catch((e) => {
  console.error("Backup failed:", e.message);
  process.exit(1);
});
