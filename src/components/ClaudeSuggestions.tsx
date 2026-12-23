import { revalidatePath } from "next/cache";
import { acceptSuggestion, ignoreSuggestion, openAdvice } from "@/lib/coach";
import { fmtKg, fmtLoad } from "@/lib/training";
import { requireUser } from "@/lib/user";

async function answer(form: FormData) {
  "use server";
  const userId = await requireUser();
  const accept = form.get("choice") === "accept";
  for (const id of form.getAll("id").map(String).slice(0, 50)) await (accept ? acceptSuggestion(userId, id) : ignoreSuggestion(userId, id));
  revalidatePath("/");
}

/** What Claude proposes for coming workouts. Shows nothing when there is nothing to decide. */
export async function ClaudeSuggestions({ userId }: { userId: string }) {
  const list = (await openAdvice(userId)).suggestions.filter((s) => s.status === "pending");
  if (!list.length) return null;
  const routines = [...new Set(list.map((s) => s.routine))];
  const only = routines.length === 1 ? routines[0] : null;
  return (
    <section className="rounded-3xl border border-[var(--good-line)] bg-[var(--card)] px-4 py-3.5" aria-labelledby="claude-h">
      <h2 id="claude-h" className="text-[17px] font-bold">Claude suggests changes for your next {only ?? "workouts"}</h2>
      <ul className="mt-1 divide-y divide-[var(--border)]">
        {list.map((s) => (
          <li key={s.id} className="py-3">
            <div className="font-semibold">{s.exercise}{!only && s.routine ? <span className="font-normal text-[var(--muted)]"> · {s.routine}</span> : null}</div>
            <div className="num text-sm text-[var(--text)]">
              {s.sets ? `${s.sets} × ${s.reps}` : `${s.reps} reps`} at {s.maxWeightKg > s.weightKg ? `${fmtKg(s.weightKg)}–${fmtKg(s.maxWeightKg)} kg` : fmtLoad(s.weightKg)} · stop at RPE {s.maxRpe}
            </div>
            <p className="mt-0.5 text-sm leading-snug text-[var(--text-70)]">{s.note}</p>
            <form action={answer} className="mt-2.5 flex gap-2">
              <input type="hidden" name="id" value={s.id} />
              <button name="choice" value="accept" aria-label={`Accept ${s.exercise}`} className="h-11 flex-1 rounded-2xl bg-[var(--accent)] text-sm font-bold text-[#0e0f12]">Accept</button>
              <button name="choice" value="ignore" aria-label={`Ignore ${s.exercise}`} className="h-11 flex-1 rounded-2xl bg-[var(--input-bg)] text-sm font-semibold text-[var(--text)]">Ignore</button>
            </form>
          </li>
        ))}
      </ul>
      {list.length > 1 && (
        <form action={answer} className="border-t border-[var(--border)] pt-3">
          {list.map((s) => <input key={s.id} type="hidden" name="id" value={s.id} />)}
          <button name="choice" value="accept" className="h-11 w-full rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-sm font-bold text-[var(--accent-text)]">Accept all {list.length}</button>
        </form>
      )}
    </section>
  );
}
