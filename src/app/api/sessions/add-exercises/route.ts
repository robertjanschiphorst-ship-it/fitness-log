import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

/**
 * POST { sessionId, exerciseIds: string[] } — add exercises to a running workout.
 * Targets come from the last time you did that exercise, else 3 × 8–12.
 */
export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.email;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const sessionId = body?.sessionId as string;
  const exerciseIds = Array.isArray(body?.exerciseIds) ? (body.exerciseIds as string[]).slice(0, 20) : [];
  if (!sessionId || exerciseIds.length === 0) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const workout = await prisma.workoutSession.findFirst({
    where: { id: sessionId, userId },
    include: { exercises: { select: { sortOrder: true } } },
  });
  if (!workout) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const exercises = await prisma.exercise.findMany({ where: { id: { in: exerciseIds } } });
  let sortOrder = workout.exercises.reduce((m, e) => Math.max(m, e.sortOrder), -1);

  for (const id of exerciseIds) {
    const ex = exercises.find((e) => e.id === id);
    if (!ex) continue;
    const previous = await prisma.sessionExercise.findFirst({
      where: { exerciseId: id, session: { userId } },
      orderBy: { session: { startedAt: "desc" } },
      select: { targetSets: true, repRangeMin: true, repRangeMax: true },
    });
    sortOrder += 1;
    await prisma.sessionExercise.create({
      data: {
        sessionId,
        exerciseId: id,
        exerciseName: ex.name,
        sortOrder,
        targetSets: previous?.targetSets ?? 3,
        repRangeMin: previous?.repRangeMin ?? 8,
        repRangeMax: previous?.repRangeMax ?? 12,
      },
    });
  }

  return NextResponse.json({ ok: true });
}
