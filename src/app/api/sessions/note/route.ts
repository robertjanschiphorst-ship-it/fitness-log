import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { NOTE_MAX } from "@/lib/training";

/** POST { sessionExerciseId, note } — save what you wrote about an exercise in a workout ("" removes it). */
export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.email;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const id = body?.sessionExerciseId;
  const note = typeof body?.note === "string" ? body.note.trim() : null;
  if (typeof id !== "string" || note === null || note.length > NOTE_MAX) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const res = await prisma.sessionExercise.updateMany({ where: { id, session: { userId } }, data: { note } });
  if (res.count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
