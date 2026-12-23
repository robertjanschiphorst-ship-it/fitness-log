import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { acceptIdea, ignoreIdea, isLongAgo, parseExercises, pastOf } from "@/lib/ideas";
import { fmtKg, fmtLoad, fmtReps } from "@/lib/training";
import { requireUser } from "@/lib/user";

export const dynamic = "force-dynamic";

const SECOND = "h-12 rounded-2xl bg-[var(--input-bg)] text-[15px] font-semibold text-[var(--text)]";

async function answer(form: FormData) {
  "use server";
  const userId = await requireUser();
  const id = String(form.get("id")), choice = form.get("choice");
  const to = choice === "saved" || choice === "once" ? await acceptIdea(userId, id, choice) : null;
  if (choice === "ignore") await ignoreIdea(userId, id);
  revalidatePath("/", "layout");
  redirect(to ?? "/templates");
}

/** A workout Claude made, before you decide what to do with it. */
export default async function IdeaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await requireUser(`/ideas/${id}`);
  const idea = await prisma.workoutIdea.findFirst({ where: { id, userId, status: "pending" } });
  if (!idea) redirect("/templates");
  const exercises = parseExercises(idea.exercises);
  const past = await pastOf(userId, exercises.map((e) => e.exerciseId));
  const sets = exercises.reduce((n, e) => n + e.sets, 0);

  return (
    <main className="min-h-screen px-4 pb-6 pt-5">
      <div className="mx-auto max-w-xl space-y-4">
        <Link href="/templates" className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--accent-text)]">← Train</Link>
        <header className="!mt-0">
          <p className="text-[13px] text-[var(--muted)]">New workout from Claude</p>
          <h1 className="display text-[30px] font-bold leading-tight">{idea.title}</h1>
          <p className="num mt-0.5 text-sm text-[var(--muted)]">{exercises.length} exercises · {sets} sets · about {idea.minutes} min</p>
        </header>
        <p className="rounded-3xl border border-[var(--good-line)] bg-[var(--good-soft)] px-4 py-3.5 text-[15px] leading-snug text-[var(--good-text)]">{idea.why}</p>
        <ul className="divide-y divide-[var(--border)] rounded-3xl border border-[var(--border)] bg-[var(--card)] px-4 py-1">
          {exercises.map((e) => {
            const p = past.get(e.exerciseId);
            const tag = !p ? "New for you" : p.times >= 10 && isLongAgo(p.last) ? "Old favourite" : null;
            return (
              <li key={e.exerciseId} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-bold">{e.name}</h2>
                  {tag && <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${p ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-[var(--good-soft)] text-[var(--good)]"}`}>{tag}</span>}
                </div>
                <p className="num text-[15px]">{e.sets} × {fmtReps(e.repsMin, e.repsMax)}{e.kg === null ? ", start light" : ` at ${fmtLoad(e.kg)}`}</p>
                <p className="mt-0.5 text-sm leading-snug text-[var(--text-70)]">{e.why}</p>
                {p && (
                  <p className="num mt-0.5 text-[13px] text-[var(--muted)]">
                    Last time, {p.last.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}:{" "}
                    {p.lastSets.every((s) => s.weightKg === 0) ? `bodyweight × ${p.lastSets.map((s) => s.reps).join(", ")}` : p.lastSets.map((s) => `${fmtKg(s.weightKg)} × ${s.reps}`).join(" · ")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <form action={answer} className="grid grid-cols-2 gap-2.5">
          <input type="hidden" name="id" value={idea.id} />
          <button name="choice" value="saved" className="col-span-2 h-[56px] rounded-2xl bg-[var(--accent)] text-base font-bold text-[#0e0f12]">Save to my routines</button>
          <button name="choice" value="once" className={SECOND}>Do it once, now</button>
          <button name="choice" value="ignore" className={SECOND}>Not for me</button>
        </form>
      </div>
    </main>
  );
}
