/**
 * Imports LiftRep CSV exports as workouts (one workout per training day).
 *
 *   Dry run (changes nothing, prints what would happen):
 *     node --env-file=.env.local scripts/import-liftrep.js <user email> file1.csv file2.csv ...
 *   Write for real: add --write
 *   Against the test copy: TURSO_DATABASE_URL=file:local-test.db node scripts/import-liftrep.js ...
 *
 * - LiftRep dates are month/day/year.
 * - Exercise names are matched with prisma/liftrep-map.txt (run import-exercise-library.js first).
 * - Duplicate rows (overlapping exports) are counted once.
 * - Days that already have a workout in the app are skipped, so it is safe to run again.
 * - Rows without reps are skipped; rows without a weight are bodyweight (0 kg).
 */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { createClient } = require("@libsql/client");
const { randomBytes } = require("crypto");
const fs = require("fs");
const path = require("path");

const id = () => "c" + Date.now().toString(36) + randomBytes(8).toString("hex");

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQ = false;
      else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...data] = rows;
  const h = header.map((x) => x.replace(/^\uFEFF/, "").trim());
  return data.map((r) => Object.fromEntries(h.map((k, i) => [k, (r[i] ?? "").trim()])));
}

async function main() {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const [userId, ...files] = args.filter((a) => a !== "--write");
  if (!userId || !userId.includes("@") || files.length === 0) {
    console.error("Usage: import-liftrep.js <user email> <file.csv> [...] [--write]");
    process.exit(1);
  }
  const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
  console.log(`Database: ${process.env.TURSO_DATABASE_URL.startsWith("file:") ? "local test copy" : "LIVE"} · ${write ? "WRITING" : "dry run"}`);

  // Name map
  const map = new Map();
  for (const line of fs.readFileSync(path.join(__dirname, "..", "prisma", "liftrep-map.txt"), "utf8").split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [name, equip, target] = line.split("|").map((x) => x.trim());
    map.set(`${name.toLowerCase()}|${equip.toLowerCase()}`, target);
  }
  const resolve = (name, equip) => map.get(`${name.toLowerCase()}|${equip.toLowerCase()}`) ?? map.get(`${name.toLowerCase()}|*`);

  const exRows = (await db.execute("SELECT id, name FROM Exercise")).rows;
  const exByName = new Map(exRows.map((r) => [String(r.name).toLowerCase(), { id: r.id, name: r.name }]));

  // Read + dedupe
  const seen = new Set();
  const unmatched = new Map();
  let total = 0, dupes = 0, noReps = 0;
  const days = new Map(); // isoDate -> Map(exerciseId -> {name, sets: []})
  for (const f of files) {
    for (const r of parseCsv(fs.readFileSync(f, "utf8"))) {
      total++;
      const key = [r.date, r.exercise, r["exercise/equipment type"], r.set, r.weight_kg, r.reps].join("|");
      if (seen.has(key)) { dupes++; continue; }
      seen.add(key);
      const reps = parseInt(r.reps, 10);
      if (!reps || reps <= 0) { noReps++; continue; }
      const target = resolve(r.exercise, r["exercise/equipment type"]);
      const ex = target && exByName.get(target.toLowerCase());
      if (!ex) {
        const k = `${r.exercise} | ${r["exercise/equipment type"]}${target ? ` → ${target} (not in library)` : ""}`;
        unmatched.set(k, (unmatched.get(k) ?? 0) + 1);
        continue;
      }
      const [m, d, y] = r.date.split("/").map(Number);
      const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (!days.has(iso)) days.set(iso, new Map());
      const day = days.get(iso);
      if (!day.has(ex.id)) day.set(ex.id, { name: ex.name, sets: [] });
      day.get(ex.id).sets.push({ order: Number(r.set) || 0, seq: total, reps, kg: parseFloat(r.weight_kg) || 0 });
    }
  }
  if (unmatched.size) {
    console.error("These exercises have no match — add them to prisma/liftrep-map.txt first:");
    for (const [k, n] of unmatched) console.error(`  ${n} × ${k}`);
    process.exit(1);
  }

  // Skip days that already have a workout
  const existing = new Set(
    (await db.execute({ sql: "SELECT substr(startedAt, 1, 10) AS d FROM WorkoutSession WHERE userId = ?", args: [userId] })).rows.map((r) => r.d)
  );
  const toImport = [...days.keys()].sort().filter((d) => !existing.has(d));
  const skippedDays = days.size - toImport.length;

  const stmts = [];
  let setCount = 0;
  for (const iso of toImport) {
    const sid = id();
    const at = `${iso}T12:00:00.000+00:00`;
    // finishedAt = startedAt: imported workouts have no recorded duration
    stmts.push({ sql: "INSERT INTO WorkoutSession (id, userId, templateId, startedAt, finishedAt) VALUES (?, ?, NULL, ?, ?)", args: [sid, userId, at, at] });
    let order = 0;
    for (const [exerciseId, ex] of days.get(iso)) {
      const sets = ex.sets.sort((a, b) => a.seq - b.seq);
      const seid = id();
      const repsList = sets.map((s) => s.reps);
      stmts.push({
        sql: "INSERT INTO SessionExercise (id, sessionId, exerciseId, sortOrder, exerciseName, targetSets, repRangeMin, repRangeMax) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        args: [seid, sid, exerciseId, order++, ex.name, sets.length, Math.min(...repsList), Math.max(...repsList)],
      });
      sets.forEach((s, i) => {
        stmts.push({ sql: 'INSERT INTO "Set" (id, sessionExerciseId, setNumber, reps, weightKg, rpe) VALUES (?, ?, ?, ?, ?, 0)', args: [id(), seid, i + 1, s.reps, s.kg] });
        setCount++;
      });
    }
  }

  console.log(`Rows read: ${total} · duplicates: ${dupes} · without reps (skipped): ${noReps}`);
  console.log(`Training days: ${days.size} · already in app (skipped): ${skippedDays} · to import: ${toImport.length}`);
  console.log(`Sets to import: ${setCount}` + (toImport.length ? ` · ${toImport[0]} → ${toImport[toImport.length - 1]}` : ""));

  if (!write) { console.log("Dry run — nothing written. Add --write to import."); return; }
  for (let i = 0; i < stmts.length; i += 400) await db.batch(stmts.slice(i, i + 400), "write");
  console.log("Import complete.");
}

main().catch((e) => { console.error("Import failed:", e.message); process.exit(1); });
