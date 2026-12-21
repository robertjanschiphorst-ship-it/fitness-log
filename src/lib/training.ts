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

export function fmtVolume(v: number): string {
  return v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0);
}
