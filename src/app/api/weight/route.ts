import { prisma } from "@/lib/prisma";
import { userFromWeightKey } from "@/lib/connector";
import { parseWeighIns } from "@/lib/weight";

const MAX_BYTES = 500_000;
const headers = { "Cache-Control": "no-store" };
const say = (message: string, status: number) => Response.json({ message }, { status, headers });

/** The iPhone shortcut posts weigh-ins here. Its key can only add them: there is nothing to read. */
export async function POST(req: Request) {
  const userId = await userFromWeightKey(req);
  if (!userId) return say("This key isn’t valid. Make a new one on the weigh-ins page of your fitness app.", 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return say("Too much data at once.", 413);
  const text = await req.text();
  if (text.length > MAX_BYTES) return say("Too much data at once.", 413);

  let body: unknown;
  try { body = JSON.parse(text); } catch { return say("That wasn’t readable.", 400); }
  const parsed = parseWeighIns(body);
  if ("error" in parsed) return say(parsed.error, 400);
  if (parsed.entries.length === 0) return say("No weigh-ins found in Apple Health.", 422);

  // Only write what is new or different, so a daily run stays quick
  const days = parsed.entries.map((e) => e.date).sort();
  const known = new Map(
    (await prisma.bodyEntry.findMany({ where: { userId, date: { gte: days[0], lte: days[days.length - 1] } } })).map((e) => [e.date, e])
  );
  const changed = parsed.entries.filter((e) => {
    const k = known.get(e.date);
    return !k || k.weightKg !== e.weightKg || (e.bodyFatPct !== null && k.bodyFatPct !== e.bodyFatPct);
  });
  await prisma.$transaction(changed.map((e) => {
    const data = { weightKg: e.weightKg, source: "apple-health", ...(e.bodyFatPct !== null ? { bodyFatPct: e.bodyFatPct } : {}) };
    return prisma.bodyEntry.upsert({
      where: { userId_date: { userId, date: e.date } },
      create: { userId, date: e.date, ...data },
      update: data,
    });
  }));
  const last = parsed.entries.reduce((a, b) => (a.date > b.date ? a : b));
  return Response.json({
    message: `${last.date}: ${last.weightKg} kg${last.bodyFatPct !== null ? `, ${last.bodyFatPct}% body fat` : ""}`,
    saved: changed.length, skipped: parsed.skipped,
  }, { headers });
}
