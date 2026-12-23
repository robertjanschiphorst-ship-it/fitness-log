import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { bestE1rm, e1rm } from "@/lib/training";

/** One exercise in a workout Claude made. kg is null for something you've never done: you find the weight yourself. */
export type IdeaExercise = { exerciseId: string; name: string; sets: number; repsMin: number; repsMax: number; kg: number | null; maxRpe: number; why: string };
export type NewIdea = {
  title: string; why: string; minutes: number;
  exercises: { exercise: string; sets: number; reps_min: number; reps_max: number; start_kg?: number; stop_at_rpe: number; why: string }[];
};

const DAY = 86_400_000;
const MAX_WAITING = 3;
export const parseExercises = (json: string) => JSON.parse(json) as IdeaExercise[];

/** What the user did before for each exercise: how often, and the sets of the last time. */
export async function pastOf(userId: string, exerciseIds: string[]) {
  const rows = await prisma.sessionExercise.findMany({
    where: { exerciseId: { in: exerciseIds }, session: { userId }, sets: { some: { reps: { gt: 0 } } } },
    orderBy: { session: { startedAt: "desc" } },
    select: { exerciseId: true, session: { select: { startedAt: true } }, sets: { orderBy: { setNumber: "asc" }, select: { weightKg: true, reps: true } } },
  });
  const past = new Map<string, { times: number; last: Date; lastSets: { weightKg: number; reps: number }[]; recentSets: { weightKg: number; reps: number }[] }>();
  for (const r of rows) {
    const p = past.get(r.exerciseId) ?? { times: 0, last: r.session.startedAt, lastSets: r.sets, recentSets: [] };
    p.times += 1;
    if (Date.now() - r.session.startedAt.getTime() < 90 * DAY) p.recentSets.push(...r.sets);
    past.set(r.exerciseId, p);
  }
  return past;
}
type Past = NonNullable<ReturnType<Awaited<ReturnType<typeof pastOf>>["get"]>>;

export const isLongAgo = (last: Date) => Date.now() - last.getTime() > 180 * DAY;

/** The weight limits hold whatever Claude sends: close to what you did lately, and lighter after a long break. */
function weightProblem(kg: number | undefined, reps: number, bodyweight: boolean, past: Past | undefined): string | null {
  if (!past) return kg === undefined || (bodyweight && kg === 0) ? null : "Never done before: leave out start_kg, the user finds a light weight.";
  if (kg === undefined) return "Done before: give start_kg, based on get_exercise_history.";
  if (kg === 0) return null;
  const top = (sets: Past["lastSets"]) => Math.max(...sets.map((s) => s.weightKg));
  const down = (n: number) => Math.floor(n * 2) / 2;
  const recent = past.recentSets.length > 0;
  const limit = recent ? down(top(past.recentSets) + Math.max(2.5, top(past.recentSets) * 0.05)) : down(top(past.lastSets) * (isLongAgo(past.last) ? 0.9 : 1));
  if (kg > limit) return `Too heavy: start at ${limit} kg or less${recent ? "" : ", because it has been a while"}.`;
  if (e1rm(kg, reps) > bestE1rm(recent ? past.recentSets : past.lastSets) * 1.05) return "Too hard for these reps compared with what the user has done.";
  return null;
}

/** Checks a complete workout from Claude and stores it for the user to accept. Returns the problems, or null when stored. */
export async function saveIdea(userId: string, idea: NewIdea): Promise<string[] | null> {
  const title = idea.title.trim(), lower = title.toLowerCase();
  const [found, routines, waiting] = await Promise.all([
    prisma.exercise.findMany({ where: { name: { in: idea.exercises.map((e) => e.exercise) } }, select: { id: true, name: true, equipment: true } }),
    prisma.workoutTemplate.findMany({ where: { userId }, select: { name: true } }),
    prisma.workoutIdea.findMany({ where: { userId, status: "pending" }, select: { id: true, title: true } }),
  ]);
  const byName = new Map(found.map((e) => [e.name, e]));
  const past = await pastOf(userId, found.map((e) => e.id));

  const problems: string[] = [];
  if (routines.some((r) => r.name.trim().toLowerCase() === lower)) problems.push("The user already has a routine with this name. Pick another title.");
  const same = waiting.find((w) => w.title.toLowerCase() === lower);
  if (!same && waiting.length >= MAX_WAITING) problems.push(`Already ${MAX_WAITING} workouts waiting for an answer. Let the user answer those first.`);
  if (new Set(idea.exercises.map((e) => e.exercise)).size < idea.exercises.length) problems.push("An exercise is in there twice.");
  if (idea.exercises.reduce((n, e) => n + e.sets, 0) > 30) problems.push("Too long: at most 30 sets in total.");
  for (const e of idea.exercises) {
    const x = byName.get(e.exercise);
    const problem = !x
      ? "unknown. Use the exact name from list_exercises."
      : e.reps_max < e.reps_min ? "reps_max is lower than reps_min." : weightProblem(e.start_kg, e.reps_min, x.equipment === "BODYWEIGHT", past.get(x.id));
    if (problem) problems.push(`${e.exercise}: ${problem}`);
  }
  if (problems.length) return problems;

  const exercises: IdeaExercise[] = idea.exercises.map((e) => {
    const x = byName.get(e.exercise)!;
    return { exerciseId: x.id, name: x.name, sets: e.sets, repsMin: e.reps_min, repsMax: e.reps_max, kg: e.start_kg ?? (x.equipment === "BODYWEIGHT" ? 0 : null), maxRpe: e.stop_at_rpe, why: e.why };
  });
  const data = { title, why: idea.why, minutes: idea.minutes, exercises: JSON.stringify(exercises), createdAt: new Date() };
  if (same) await prisma.workoutIdea.updateMany({ where: { id: same.id, userId, status: "pending" }, data });
  else await prisma.workoutIdea.create({ data: { userId, ...data } });
  return null;
}

export const waitingIdeas = (userId: string) => prisma.workoutIdea.findMany({ where: { userId, status: "pending" }, orderBy: { createdAt: "desc" } });

/** Turns an idea into a routine ("saved") or into one workout that starts now ("once"). A second tap changes nothing. */
export async function acceptIdea(userId: string, id: string, how: "saved" | "once"): Promise<string | null> {
  const newId = randomUUID();
  const claimed = await prisma.workoutIdea.updateMany({
    where: { id, userId, status: "pending" }, data: { status: how, ...(how === "saved" ? { templateId: newId } : { sessionId: newId }) },
  });
  const idea = await prisma.workoutIdea.findFirst({ where: { id, userId } });
  if (!idea) return null;
  if (!claimed.count) return idea.templateId ? `/templates/${idea.templateId}` : idea.sessionId ? `/sessions/${idea.sessionId}` : null;

  const exercises = parseExercises(idea.exercises), list = exercises.map((e, i) => ({
    exerciseId: e.exerciseId, sortOrder: i, targetSets: e.sets, repRangeMin: e.repsMin, repRangeMax: e.repsMax,
  }));
  try {
    if (how === "saved") {
      await prisma.workoutTemplate.create({ data: { id: newId, userId, name: idea.title, exercises: { create: list } } });
      return `/templates/${newId}`;
    }
    await prisma.workoutSession.create({ data: { id: newId, userId, exercises: { create: list.map((e, i) => ({ ...e, exerciseName: exercises[i].name })) } } });
    return `/sessions/${newId}`;
  } catch (e) {
    await prisma.workoutIdea.updateMany({ where: { id, userId }, data: { status: "pending", templateId: null, sessionId: null } });
    throw e;
  }
}

export const ignoreIdea = (userId: string, id: string) =>
  prisma.workoutIdea.updateMany({ where: { id, userId, status: "pending" }, data: { status: "ignored" } });

/** The idea a workout came from, for its planned weights and its name. */
export const ideaOf = (userId: string, session: { id: string; templateId: string | null }) =>
  prisma.workoutIdea.findFirst({ where: { userId, OR: [{ sessionId: session.id }, ...(session.templateId ? [{ templateId: session.templateId }] : [])] } });

/** Names of workouts done once, by workout id: they have no routine to take a name from. */
export async function onceTitles(userId: string) {
  const rows = await prisma.workoutIdea.findMany({ where: { userId, status: "once" }, select: { sessionId: true, title: true } });
  return new Map(rows.map((r) => [r.sessionId!, r.title]));
}
