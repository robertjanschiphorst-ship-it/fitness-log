/** Small training helpers shared by the workout and home screens. */

/** Estimated one-rep max (Epley formula). */
export function e1rm(weightKg: number, reps: number): number {
  if (reps <= 0 || weightKg <= 0) return 0;
  return reps === 1 ? weightKg : weightKg * (1 + reps / 30);
}

export function bestE1rm(sets: { weightKg: number; reps: number }[]): number {
  return sets.reduce((m, s) => Math.max(m, e1rm(s.weightKg, s.reps)), 0);
}

/** Weight jump for the +/− buttons, by equipment. */
export function weightStep(equipment?: string | null): number {
  if (equipment === "DUMBBELL" || equipment === "KETTLEBELL") return 2;
  if (equipment === "CABLE" || equipment === "MACHINE") return 2.5;
  return 2.5;
}

/** Muscle groups in the database → the groups shown in insights. */
export const DISPLAY_GROUPS: { name: string; muscles: string[] }[] = [
  { name: "Chest", muscles: ["Chest"] },
  { name: "Back", muscles: ["Back", "Traps"] },
  { name: "Shoulders", muscles: ["Shoulders"] },
  { name: "Biceps", muscles: ["Biceps"] },
  { name: "Triceps", muscles: ["Triceps"] },
  { name: "Legs", muscles: ["Quads", "Hamstrings", "Glutes", "Calves"] },
  { name: "Core", muscles: ["Core"] },
];

/** Filter chips in the "add exercise" sheet. */
export const PICKER_GROUPS: { name: string; muscles: string[] }[] = [
  { name: "Chest", muscles: ["Chest"] },
  { name: "Back", muscles: ["Back", "Traps"] },
  { name: "Shoulders", muscles: ["Shoulders"] },
  { name: "Arms", muscles: ["Biceps", "Triceps", "Forearms"] },
  { name: "Legs", muscles: ["Quads", "Hamstrings", "Glutes", "Calves"] },
  { name: "Core", muscles: ["Core"] },
];

export const EQUIPMENT_LABEL: Record<string, string> = {
  BARBELL: "Barbell",
  DUMBBELL: "Dumbbell",
  MACHINE: "Machine",
  SMITH_MACHINE: "Smith machine",
  CABLE: "Cable",
  BODYWEIGHT: "Bodyweight",
  KETTLEBELL: "Kettlebell",
  OTHER: "Other",
};

/** Order of the equipment buttons on the switch */
export const EQUIPMENT_ORDER = Object.keys(EQUIPMENT_LABEL);

export const RPE_MEANING: Record<number, string> = {
  5: "Easy — 5 or more reps left",
  6: "Fairly easy — about 4 reps left",
  7: "Solid — about 3 reps left",
  8: "Hard — about 2 reps left",
  9: "Very hard — 1 rep left at most",
  10: "All out — nothing left",
};

export function fmtKg(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, "");
}

/** Longest note per exercise */
export const NOTE_MAX = 500;

/** "82.5 kg", or "bodyweight" when nothing is added */
export function fmtLoad(v: number): string {
  return v === 0 ? "bodyweight" : `${fmtKg(v)} kg`;
}

export function fmtVolume(v: number): string {
  return v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0);
}

// ── Equipment variants (Barbell ⇄ Dumbbell switch) ─────────────────────────
// Names that are the "same movement" but don't share a base name
const VARIANT_ALIASES: Record<string, string> = {
  "incline dumbbell press": "incline bench press",
  "dumbbell shoulder press": "overhead press",
  "dumbbell skullcrusher": "skullcrusher",
  "ez bar skullcrusher": "skullcrusher",
  "dumbbell shrug": "shrug",
  "barbell shrug": "shrug",
};
const EQUIPMENT_WORDS = /\b(barbell|dumbbell|cable|machine|smith machine|smith|ez bar|kettlebell)\b/g;

/** "Dumbbell Bench Press" and "Bench Press" share the key "bench press". */
export function variantKey(name: string): string {
  const n = name.toLowerCase().trim();
  if (VARIANT_ALIASES[n]) return VARIANT_ALIASES[n];
  return n.replace(/\(.*?\)/g, "").replace(EQUIPMENT_WORDS, "").replace(/\s+/g, " ").trim();
}

/** Other library exercises that are the same movement with different equipment (one per equipment type). */
type VariantLike = { id: string; name: string; equipment: string };
export function findVariants<T extends VariantLike>(ex: VariantLike, library: T[]): T[] {
  const key = variantKey(ex.name);
  if (!key) return [];
  const byEquipment = new Map<string, T>();
  for (const e of library) {
    if (e.id === ex.id || e.equipment === ex.equipment || variantKey(e.name) !== key) continue;
    if (!byEquipment.has(e.equipment)) byEquipment.set(e.equipment, e);
  }
  return Array.from(byEquipment.values());
}

/** Target reps as text: "8–10", or just "12" when both ends are the same. */
export const fmtReps = (min: number, max: number) => (min === max ? `${min}` : `${min}–${max}`);
