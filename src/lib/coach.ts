import { prisma } from "@/lib/prisma";
import { e1rm } from "@/lib/training";

export type Advice = { exercise: string; start_kg: number; max_kg: number; reps: number; stop_at_rpe: number; why: string };

const DAY = 86_400_000;
const tidy = (n: number) => Math.round(n * 100) / 100;

/**
 * Checks one piece of advice from Claude and saves it as a suggestion. The limits hold whatever Claude
 * sends: only exercises trained lately, no big jumps, inside the routine's reps, never an all-out set.
 */
export async function saveSuggestion(userId: string, a: Advice): Promise<string | null> {
  const exercise = await prisma.exercise.findUnique({ where: { name: a.exercise }, select: { id: true } });
  if (!exercise) return "Unknown exercise. Use the exact name from list_exercises.";
  const exerciseId = exercise.id;
  if (a.max_kg < a.start_kg) return "max_kg is lower than start_kg.";

  const [recent, routines] = await Promise.all([
    prisma.set.findMany({
      where: { reps: { gt: 0 }, sessionExercise: { exerciseId, session: { userId, startedAt: { gte: new Date(Date.now() - 90 * DAY) } } } },
      select: { weightKg: true, reps: true },
    }),
    prisma.templateExercise.findMany({ where: { exerciseId, template: { userId } }, select: { repRangeMin: true, repRangeMax: true } }),
  ]);
  if (!recent.length) return "Not trained in the last 90 days, so there is nothing to base this on.";

  const heaviest = Math.max(...recent.map((s) => s.weightKg));
  const limit = heaviest + Math.max(5, heaviest * 0.05);
  if (a.max_kg > limit) return `Too big a jump: the most allowed now is ${tidy(limit)} kg.`;
  const best = Math.max(...recent.map((s) => e1rm(s.weightKg, s.reps)));
  if (best > 0 && e1rm(a.max_kg, a.reps) > best * 1.1) return "Too hard: that is far above the recent best for these reps.";
  if (routines.length && !routines.some((r) => a.reps >= r.repRangeMin && a.reps <= r.repRangeMax)) {
    return `Reps must fit the routine: ${routines.map((r) => `${r.repRangeMin}–${r.repRangeMax}`).join(" or ")}.`;
  }

  const data = { weightKg: a.start_kg, maxWeightKg: a.max_kg, reps: a.reps, maxRpe: a.stop_at_rpe, note: a.why, status: "pending", createdAt: new Date() };
  await prisma.coachSuggestion.upsert({ where: { userId_exerciseId: { userId, exerciseId } }, create: { userId, exerciseId, ...data }, update: data });
  return null;
}

/** Plans and suggestions that still count: the exercise hasn't been trained since they were written. */
export async function openAdvice(userId: string) {
  const [notes, suggestions] = await Promise.all([
    prisma.coachNote.findMany({ where: { userId } }),
    prisma.coachSuggestion.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
  ]);
  const ids = [...new Set([...notes, ...suggestions].map((x) => x.exerciseId))];
  if (!ids.length) return { plans: [], suggestions: [] };
  const [exercises, links, lastDone] = await Promise.all([
    prisma.exercise.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
    prisma.templateExercise.findMany({ where: { exerciseId: { in: ids }, template: { userId } }, select: { exerciseId: true, targetSets: true, template: { select: { name: true } } } }),
    Promise.all(ids.map(async (id) => [id, (await prisma.workoutSession.findFirst({
      where: { userId, exercises: { some: { exerciseId: id, sets: { some: {} } } } }, orderBy: { startedAt: "desc" }, select: { startedAt: true },
    }))?.startedAt] as const)),
  ]);
  const name = new Map(exercises.map((x) => [x.id, x.name]));
  const last = new Map(lastDone);
  const describe = <T extends { exerciseId: string; createdAt: Date }>(rows: T[]) =>
    rows.filter((r) => name.has(r.exerciseId) && !((last.get(r.exerciseId)?.getTime() ?? 0) > r.createdAt.getTime())).map((r) => {
      const link = links.find((l) => l.exerciseId === r.exerciseId);
      return { ...r, exercise: name.get(r.exerciseId)!, routine: link?.template.name ?? null, sets: link?.targetSets ?? null };
    });
  return { plans: describe(notes), suggestions: describe(suggestions) };
}

export async function acceptSuggestion(userId: string, id: string) {
  const s = await prisma.coachSuggestion.findFirst({ where: { id, userId, status: "pending" } });
  if (!s) return;
  const data = { weightKg: s.weightKg, maxWeightKg: s.maxWeightKg, reps: s.reps, maxRpe: s.maxRpe, note: s.note, createdAt: new Date() };
  await prisma.$transaction([
    prisma.coachNote.upsert({ where: { userId_exerciseId: { userId, exerciseId: s.exerciseId } }, create: { userId, exerciseId: s.exerciseId, ...data }, update: data }),
    prisma.coachSuggestion.deleteMany({ where: { id, userId } }),
  ]);
}

/** Kept as "ignored", so Claude can see it was turned down and doesn't repeat it. */
export const ignoreSuggestion = (userId: string, id: string) =>
  prisma.coachSuggestion.updateMany({ where: { id, userId }, data: { status: "ignored" } });
