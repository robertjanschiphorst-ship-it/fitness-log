import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

export async function POST(req: Request) {
  try {
    const session = await auth();
    const userId = session?.user?.email;
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const sessionExerciseId = body?.sessionExerciseId as string;
    const reps = Number(body?.reps);
    const weightKg = Number(body?.weightKg);
    const rpe = body?.rpe != null && body.rpe !== "" ? Number(body.rpe) : null;

    if (!sessionExerciseId || !reps || isNaN(weightKg)) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }

    // Only allow logging into your own workout
    const se = await prisma.sessionExercise.findFirst({
      where: { id: sessionExerciseId, session: { userId } },
      select: { id: true },
    });
    if (!se) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const lastSet = await prisma.set.findFirst({
      where: { sessionExerciseId },
      orderBy: { setNumber: "desc" },
      select: { setNumber: true },
    });

    const created = await prisma.set.create({
      data: {
        setNumber: (lastSet?.setNumber ?? 0) + 1,
        reps,
        weightKg,
        // The rpe column is NOT NULL in the database: 0 means "not rated".
        rpe: rpe ?? 0,
        sessionExercise: { connect: { id: sessionExerciseId } },
      },
      select: { id: true },
    });

    return NextResponse.json({ ok: true, id: created.id });
  } catch (e: unknown) {
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Server error" }, { status: 500 });
  }
}
