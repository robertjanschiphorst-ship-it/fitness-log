import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { Equipment, MovementPattern } from "@prisma/client";

/** POST { name, equipment, muscles: string[] } — create your own exercise. Returns its id. */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const name = String(body?.name ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const equipment = (Object.values(Equipment) as string[]).includes(body?.equipment) ? (body.equipment as Equipment) : Equipment.OTHER;
  const muscles = Array.isArray(body?.muscles) ? (body.muscles as string[]).slice(0, 4) : [];
  if (name.length < 2) return NextResponse.json({ error: "Give the exercise a name" }, { status: 400 });

  const existing = await prisma.exercise.findFirst({ where: { name: { equals: name } } });
  if (existing) return NextResponse.json({ id: existing.id, existed: true });

  const groups = await prisma.muscleGroup.findMany({ where: { name: { in: muscles } } });
  const lower = ["Quads", "Hamstrings", "Glutes", "Calves"];
  const created = await prisma.exercise.create({
    data: {
      name,
      equipment,
      movementPattern: MovementPattern.OTHER,
      isLowerBody: muscles.some((m) => lower.includes(m)),
      isCompound: muscles.length > 1,
      isGlobal: false,
      muscleGroups: { create: groups.map((g) => ({ muscleGroupId: g.id })) },
    },
    select: { id: true },
  });
  return NextResponse.json({ id: created.id });
}
