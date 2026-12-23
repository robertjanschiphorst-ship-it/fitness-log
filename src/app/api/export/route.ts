import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

export const dynamic = "force-dynamic";

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** GET /api/export → CSV download of every set the signed-in user has logged. */
export async function GET() {
  const session = await auth();
  const userId = session?.user?.email;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [sessions, templates] = await Promise.all([
    prisma.workoutSession.findMany({
      where: { userId },
      orderBy: { startedAt: "asc" },
      include: {
        exercises: {
          orderBy: { sortOrder: "asc" },
          include: { sets: { orderBy: { setNumber: "asc" } } },
        },
      },
    }),
    prisma.workoutTemplate.findMany({ where: { userId }, select: { id: true, name: true } }),
  ]);
  const templateName = new Map(templates.map((t) => [t.id, t.name]));

  const header = [
    "date", "startedAt", "finishedAt", "workout", "exerciseOrder", "exercise",
    "setNumber", "reps", "weightKg", "rpe", "volumeFeedback", "note",
  ];
  const lines = [header.join(",")];
  for (const s of sessions) {
    const workout = s.templateId ? templateName.get(s.templateId) ?? "" : "";
    for (const e of s.exercises) {
      for (const set of e.sets) {
        lines.push(
          [
            s.startedAt.toISOString().slice(0, 10), s.startedAt, s.finishedAt, workout,
            e.sortOrder + 1, e.exerciseName, set.setNumber, set.reps, set.weightKg, set.rpe,
            s.volumeFeedback, e.note,
          ].map(csvCell).join(",")
        );
      }
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  return new NextResponse(lines.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fitness-log-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
