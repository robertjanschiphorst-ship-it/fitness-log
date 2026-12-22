import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { createWeightKey, hasWeightKey, isAllowedEmail, removeWeightKey } from "@/lib/connector";
import { requireUser } from "@/lib/user";
import { NewKey } from "./NewKey";

export const dynamic = "force-dynamic";

async function makeKey() {
  "use server";
  const userId = await requireUser();
  if (!isAllowedEmail(userId)) redirect("/sign-in");
  const h = await headers();
  return createWeightKey(userId, `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`);
}
async function turnOff() {
  "use server";
  await removeWeightKey(await requireUser());
  redirect("/connect/weight");
}

export default async function WeighInsPage() {
  const userId = await requireUser("/connect/weight");
  const [on, last, count] = await Promise.all([
    hasWeightKey(userId),
    prisma.bodyEntry.findFirst({ where: { userId }, orderBy: { date: "desc" } }),
    prisma.bodyEntry.count({ where: { userId } }),
  ]);
  return (
    <main className="flex min-h-screen items-center justify-center p-5">
      <div className="w-full max-w-sm space-y-5 rounded-[28px] border border-[var(--border)] bg-[var(--card)] p-6">
        <Link href="/" className="-my-2 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--accent-text)]">← Back</Link>
        <h1 className="display text-2xl font-bold">Weigh-ins from your iPhone</h1>
        <p className="text-[var(--muted)]">
          {last ? `Latest: ${last.weightKg} kg${last.bodyFatPct != null ? `, ${last.bodyFatPct}% body fat` : ""} on ${last.date}. ${count} days in total.` : "No weigh-ins yet."}
        </p>
        <NewKey action={makeKey} label={on ? "Make a new key" : "Make a key"} />
        <p className="text-sm text-[var(--muted)]">The key can only add weigh-ins. {on ? "Making a new one switches the old one off." : ""}</p>
        {on && (
          <form action={turnOff}>
            <button className="min-h-12 w-full rounded-2xl border border-[var(--border)] px-4 font-semibold text-[var(--text)]">Switch off</button>
          </form>
        )}
      </div>
    </main>
  );
}
