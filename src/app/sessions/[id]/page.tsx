import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/user";
import { ideaOf, parseExercises } from "@/lib/ideas";
import { bestE1rm, findVariants } from "@/lib/training";
import { WorkoutView, type WorkoutExercise, type LibraryExercise } from "./WorkoutView";

export const dynamic = "force-dynamic";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await requireUser();

  const session = await prisma.workoutSession.findFirst({
    where: { id, userId },
    include: {
      exercises: {
        orderBy: { sortOrder: "asc" },
        include: {
          exercise: { include: { muscleGroups: { include: { muscleGroup: true } } } },
          sets: { orderBy: { setNumber: "asc" } },
        },
      },
    },
  });
  if (!session) return notFound();

  const template = session.templateId
    ? await prisma.workoutTemplate.findFirst({ where: { id: session.templateId, userId }, select: { name: true } })
    : null;

  // Exercise library for "add exercise", plus the ones you do most often
  const libraryRaw = await prisma.exercise.findMany({
    orderBy: { name: "asc" },
    include: { muscleGroups: { include: { muscleGroup: true } } },
  });
  const library: LibraryExercise[] = libraryRaw.map((e) => ({
    id: e.id,
    name: e.name,
    equipment: e.equipment,
    muscles: e.muscleGroups.map((m) => m.muscleGroup.name),
  }));
  // Advice written before this workout, for the first time each exercise is done after it
  const notes = new Map(
    (await prisma.coachNote.findMany({ where: { userId, createdAt: { lt: session.startedAt } } })).map((n) => [n.exerciseId, n])
  );
  // A workout Claude made brings its own plan, until each exercise has been trained once
  const idea = await ideaOf(userId, session);
  const planned = new Map((idea ? parseExercises(idea.exercises) : []).map((e) => [e.exerciseId, e]));
  const exercises: WorkoutExercise[] = await Promise.all(
    session.exercises.map(async (se) => {
      const [prevSession, pr, prevNote] = await Promise.all([
      prisma.workoutSession.findFirst({
        where: {
          userId,
          id: { not: session.id },
          startedAt: { lt: session.startedAt },
          exercises: { some: { exerciseId: se.exerciseId, sets: { some: {} } } },
        },
        orderBy: { startedAt: "desc" },
        include: {
          exercises: {
            where: { exerciseId: se.exerciseId },
            include: { sets: { orderBy: { setNumber: "asc" } } },
          },
        },
      }),
      prisma.set.aggregate({
        where: { sessionExercise: { exerciseId: se.exerciseId, session: { userId, id: { not: session.id } } } },
        _max: { weightKg: true },
      }),
      prisma.sessionExercise.findFirst({
        where: { exerciseId: se.exerciseId, note: { not: "" }, session: { userId, startedAt: { lt: session.startedAt } } },
        orderBy: { session: { startedAt: "desc" } },
        select: { note: true, session: { select: { startedAt: true } } },
      }),
      ]);
      const prevSets = prevSession?.exercises.flatMap((e) => e.sets) ?? [];

      const note = notes.get(se.exerciseId);
      const stillNew = (since: Date) => !(prevSession && prevSession.startedAt > since);
      const plan = idea && stillNew(idea.createdAt) && !(note && note.createdAt > idea.createdAt) ? planned.get(se.exerciseId) : undefined;
      const coach = plan
        ? plan.kg === null ? null : { weightKg: plan.kg, maxWeightKg: plan.kg, reps: plan.repsMin, maxRpe: plan.maxRpe, note: plan.why }
        : note && stillNew(note.createdAt)
          ? { weightKg: note.weightKg, maxWeightKg: note.maxWeightKg, reps: note.reps, maxRpe: note.maxRpe, note: note.note }
          : null;

      const prevTop = prevSets.length ? Math.max(...prevSets.map((s) => s.weightKg)) : null;
      return {
        id: se.id,
        exerciseId: se.exerciseId,
        name: se.exerciseName ?? se.exercise.name,
        equipment: se.exercise.equipment,
        muscles: se.exercise.muscleGroups.map((m) => m.muscleGroup.name),
        variants: findVariants({ id: se.exerciseId, name: se.exercise.name, equipment: se.exercise.equipment }, library).map(
          (v) => ({ id: v.id, name: v.name, equipment: v.equipment })
        ),
        targetSets: se.targetSets,
        repRangeMin: se.repRangeMin,
        repRangeMax: se.repRangeMax,
        sets: se.sets.map((s) => ({ id: s.id, setNumber: s.setNumber, reps: s.reps, weightKg: s.weightKg, rpe: s.rpe })),
        prev: prevSession
          ? {
              date: prevSession.startedAt.toISOString(),
              sets: prevSets.map((s) => ({ reps: s.reps, weightKg: s.weightKg, rpe: s.rpe })),
            }
          : null,
        prevBestE1rm: prevSets.length ? bestE1rm(prevSets) : null,
        allTimePrKg: pr._max.weightKg ?? null,
        coach,
        firstTime: plan?.kg === null ? plan.why : null,
        note: se.note,
        lastNote: prevNote ? { date: prevNote.session.startedAt.toISOString(), note: prevNote.note } : null,
        defaultWeight: coach?.weightKg ?? prevTop ?? (se.exercise.equipment === "BODYWEIGHT" ? 0 : plan && se.exercise.equipment !== "BARBELL" ? 5 : 20),
        defaultReps: coach ? coach.reps : prevSets.length ? prevSets[0].reps : se.repRangeMin,
      };
    })
  );

  const usage = await prisma.sessionExercise.groupBy({
    by: ["exerciseId"],
    where: { session: { userId } },
    _count: { exerciseId: true },
    orderBy: { _count: { exerciseId: "desc" } },
    take: 20,
  });
  const inWorkout = new Set(session.exercises.map((e) => e.exerciseId));
  const oftenIds = usage.map((u) => u.exerciseId).filter((x) => !inWorkout.has(x)).slice(0, 8);

  return (
    <WorkoutView
      sessionId={session.id}
      title={template?.name ?? idea?.title ?? "Workout"}
      startedAt={session.startedAt.toISOString()}
      finishedAt={session.finishedAt?.toISOString() ?? null}
      exercises={exercises}
      library={library}
      oftenIds={oftenIds}
    />
  );
}
