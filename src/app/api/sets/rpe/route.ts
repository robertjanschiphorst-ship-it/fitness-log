import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

/** POST { setId, rpe } — record how hard a just-logged set felt (0 = not rated). */
export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.email;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { setId, rpe } = await req.json();
  const value = Number(rpe);
  if (!setId || !Number.isInteger(value) || value < 0 || value > 10) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const res = await prisma.set.updateMany({
    where: { id: setId, sessionExercise: { session: { userId } } },
    data: { rpe: value },
  });
  if (res.count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
