import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

/**
 * POST { sessionExerciseId, exerciseId } — switch an exercise in a workout to another
 * version (e.g. Bench Press → Dumbbell Bench Press). Sets already logged move with it.
 */
export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.email;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const sessionExerciseId = body?.sessionExerciseId;
  const exerciseId = body?.exerciseId;
  if (typeof sessionExerciseId !== "string" || typeof exerciseId !== "string") {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const [se, exercise] = await Promise.all([
    prisma.sessionExercise.findFirst({ where: { id: sessionExerciseId, session: { userId } }, select: { id: true } }),
    prisma.exercise.findUnique({ where: { id: exerciseId }, select: { id: true, name: true } }),
  ]);
  if (!se || !exercise) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.sessionExercise.update({
    where: { id: se.id },
    data: { exerciseId: exercise.id, exerciseName: exercise.name },
  });
  return NextResponse.json({ ok: true });
}
