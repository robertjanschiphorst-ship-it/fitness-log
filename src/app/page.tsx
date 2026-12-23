import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { ThemeToggle } from "@/components/ThemeToggle";
import { WeekView } from "@/components/WeekView";
import { IdeaLinks } from "@/components/IdeaLinks";
import { onceTitles } from "@/lib/ideas";
import { ClaudeSuggestions } from "@/components/ClaudeSuggestions";
import { StartSessionButton } from "@/app/templates/[id]/StartSessionButton";
import { signOut } from "@/auth";
import { requireUser } from "@/lib/user";
import { isConnected, maySuggest } from "@/lib/connector";
import { DISPLAY_GROUPS, fmtVolume } from "@/lib/training";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;

export default async function Home() {
  const userId = await requireUser();
  const now = new Date();

  const [recentSessions, templates, totalSessions, weekViewRaw, lastWeekSets, fourWeekCount, lastWeighIn, claudeOn, suggestOn] = await Promise.all([
    prisma.workoutSession.findMany({
      where: { userId },
      orderBy: { startedAt: "desc" },
      take: 5,
      include: { exercises: { include: { sets: { select: { reps: true, weightKg: true } } } } },
    }),
    prisma.workoutTemplate.findMany({ where: { userId }, orderBy: { name: "asc" }, include: { exercises: { select: { id: true } } } }),
    prisma.workoutSession.count({ where: { userId } }),
    prisma.workoutSession.findMany({
      where: { userId, startedAt: { gte: new Date(now.getTime() - 365 * DAY) } },
      select: { id: true, startedAt: true },
    }),
    prisma.set.findMany({
      where: { sessionExercise: { session: { userId, startedAt: { gte: new Date(now.getTime() - 7 * DAY) } } } },
      select: { sessionExercise: { select: { exercise: { select: { muscleGroups: { select: { muscleGroup: { select: { name: true } } } } } } } } },
    }),
    prisma.workoutSession.count({ where: { userId, startedAt: { gte: new Date(now.getTime() - 28 * DAY) } } }),
    prisma.bodyEntry.findFirst({ where: { userId }, orderBy: { date: "desc" } }),
    isConnected(userId),
    maySuggest(userId),
  ]);

  const weekViewSessions = weekViewRaw.map((s) => ({ id: s.id, isoDate: s.startedAt.toISOString() }));
  const templateName = new Map(templates.map((t) => [t.id, t.name]));

  // Sets per muscle group over the last 7 days (a set counts once for each group it trains)
  const setsPerGroup = DISPLAY_GROUPS.map((g) => ({
    name: g.name,
    sets: lastWeekSets.filter((s) =>
      s.sessionExercise.exercise.muscleGroups.some((m) => g.muscles.includes(m.muscleGroup.name))
    ).length,
  }));
  const maxSets = Math.max(20, ...setsPerGroup.map((g) => g.sets));

  // Suggested next: the routine you haven't done for the longest time
  const lastByTemplate = await Promise.all(
    templates.map(async (t) => {
      const last = await prisma.workoutSession.findFirst({
        where: { userId, templateId: t.id },
        orderBy: { startedAt: "desc" },
        select: { startedAt: true },
      });
      return { t, last: last?.startedAt ?? null };
    })
  );
  const suggestion = lastByTemplate.sort((a, b) => (a.last?.getTime() ?? 0) - (b.last?.getTime() ?? 0))[0];
  const daysSince = (d: Date | null) => (d ? Math.floor((now.getTime() - d.getTime()) / DAY) : null);

  const last = recentSessions[0];
  const lastDays = last ? daysSince(last.startedAt) : null;
  const headline =
    lastDays === 0
      ? `Nice ${last && last.templateId && templateName.has(last.templateId) ? templateName.get(last.templateId)!.toLowerCase() : "workout"}.`
      : lastDays != null && lastDays >= 4
      ? "Time to get back in."
      : "Ready when you are.";

  const once = await onceTitles(userId);
  function sessionTitle(s: (typeof recentSessions)[number]) {
    if (s.templateId && templateName.has(s.templateId)) return templateName.get(s.templateId)!;
    if (once.has(s.id)) return once.get(s.id)!;
    if (s.exercises.length === 0) return "Empty session";
    const names = s.exercises.map((e) => e.exerciseName).slice(0, 2).join(", ");
    return s.exercises.length > 2 ? `${names} +${s.exercises.length - 2}` : names;
  }
  const sessionSets = (s: (typeof recentSessions)[number]) => s.exercises.flatMap((e) => e.sets);

  return (
    <main className="min-h-screen px-4 pb-6 pt-5">
      <div className="mx-auto max-w-xl space-y-4">
        <header className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[13px] text-[var(--muted)]">
              {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
            </div>
            <h1 className="display mt-0.5 text-[30px] font-bold leading-tight">{headline}</h1>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <ThemeToggle />
            <form action={async () => { "use server"; await signOut({ redirectTo: "/sign-in" }); }}>
              <button type="submit" aria-label="Sign out" className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--text)]">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 3v9" /><path d="M6.4 6.4a8 8 0 1 0 11.2 0" /></svg>
              </button>
            </form>
          </div>
        </header>

        {suggestion && (
          <section className="flex items-center gap-3 rounded-3xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3.5" aria-label="Suggested next workout">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--accent-text)]">Suggested next</div>
              <div className="mt-0.5 truncate text-[17px] font-bold">{suggestion.t.name}</div>
              <div className="text-[13px] text-[var(--text-70)]">
                {suggestion.last ? `Last done ${daysSince(suggestion.last) === 0 ? "today" : `${daysSince(suggestion.last)} days ago`}` : "Not done yet"}
              </div>
            </div>
            <StartSessionButton templateId={suggestion.t.id} label="Start" />
          </section>
        )}

        <ClaudeSuggestions userId={userId} />
        <IdeaLinks userId={userId} />

        <WeekView sessions={weekViewSessions} />

        <div className="num flex items-center gap-3 px-1 text-[13px] text-[var(--muted)]">
          <span><span className="font-bold text-[var(--text)]">{fourWeekCount}</span> workouts in 4 weeks</span>
          <span aria-hidden="true">·</span>
          <span><span className="font-bold text-[var(--text)]">{totalSessions}</span> all time</span>
        </div>

        <Link href="/connect/weight" className="flex min-h-14 items-center justify-between gap-3 rounded-3xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 hover:bg-[var(--card-hover)]">
          <span className="min-w-0">
            <span className="block text-sm font-semibold">Weigh-ins</span>
            <span className="block text-[13px] text-[var(--muted)]">
              {lastWeighIn
                ? `${lastWeighIn.weightKg} kg on ${new Date(`${lastWeighIn.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
                : "Connect your iPhone"}
            </span>
          </span>
          <span aria-hidden="true" className="text-[var(--accent-text)]">→</span>
        </Link>

        <Link href="/connect/claude" className="flex min-h-14 items-center justify-between gap-3 rounded-3xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 hover:bg-[var(--card-hover)]">
          <span className="min-w-0">
            <span className="block text-sm font-semibold">Claude</span>
            <span className="block text-[13px] text-[var(--muted)]">
              {!claudeOn ? "Not connected" : `Workout suggestions are ${suggestOn ? "on" : "off"}`}
            </span>
          </span>
          <span aria-hidden="true" className="text-[var(--accent-text)]">→</span>
        </Link>

        <section className="rounded-3xl border border-[var(--border)] bg-[var(--card)] px-4 py-3.5" aria-labelledby="muscles-h">
          <div className="flex items-baseline justify-between">
            <h2 id="muscles-h" className="text-sm font-semibold">Sets per muscle · last 7 days</h2>
            <span className="text-xs text-[var(--muted)]">aim 10–20</span>
          </div>
          <ul className="mt-3 space-y-2.5">
            {setsPerGroup.map((g) => {
              const color = g.sets === 0 ? "var(--warn)" : g.sets < 10 ? "var(--accent)" : g.sets > 20 ? "var(--accent)" : "var(--good)";
              return (
                <li key={g.name} className="flex items-center gap-2.5">
                  <span className="w-[74px] text-[13px] text-[var(--text-70)]">{g.name}</span>
                  <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--input-bg)]" aria-hidden="true">
                    {/* target band 10–20 */}
                    <span className="absolute inset-y-0 border-x border-[var(--text-25)]" style={{ left: `${(10 / maxSets) * 100}%`, width: `${(10 / maxSets) * 100}%` }} />
                    <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(3, (g.sets / maxSets) * 100)}%`, background: color }} />
                  </span>
                  <span className="num w-7 text-right text-[13px] font-bold" style={{ color: g.sets === 0 ? "var(--warn)" : undefined }}>
                    {g.sets}
                  </span>
                </li>
              );
            })}
          </ul>
          {setsPerGroup.some((g) => g.sets === 0) && (
            <p className="mt-3 text-[13px] text-[var(--text-70)]">
              Not trained this week: {setsPerGroup.filter((g) => g.sets === 0).map((g) => g.name.toLowerCase()).join(", ")}.
            </p>
          )}
        </section>

        <section className="space-y-2" aria-labelledby="quick-h">
          <div className="flex items-center justify-between px-1">
            <h2 id="quick-h" className="text-sm font-semibold">Your routines</h2>
            <Link href="/templates" className="text-[13px] font-semibold text-[var(--accent-text)]">All routines →</Link>
          </div>
          {templates.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 text-center">
              <p className="text-sm text-[var(--muted)]">No routines yet.</p>
              <Link href="/templates/new" className="mt-2 inline-block text-sm font-semibold text-[var(--accent-text)]">Create your first routine →</Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {templates.slice(0, 6).map((t) => (
                <Link key={t.id} href={`/templates/${t.id}`} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 hover:bg-[var(--card-hover)]">
                  <div className="truncate text-sm font-semibold">{t.name}</div>
                  <div className="mt-0.5 text-xs text-[var(--muted)]">{t.exercises.length} exercise{t.exercises.length !== 1 ? "s" : ""}</div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2" aria-labelledby="recent-h">
          <div className="flex items-center justify-between px-1">
            <h2 id="recent-h" className="text-sm font-semibold">Recent workouts</h2>
            <Link href="/history" className="text-[13px] font-semibold text-[var(--accent-text)]">Full history →</Link>
          </div>
          {recentSessions.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 text-center text-sm text-[var(--muted)]">
              No workouts yet — start a routine to begin tracking.
            </div>
          ) : (
            <div className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--card)]">
              {recentSessions.map((s, i) => {
                const sets = sessionSets(s);
                const vol = sets.reduce((v, x) => v + x.reps * x.weightKg, 0);
                return (
                  <Link key={s.id} href={`/sessions/${s.id}`} className={`flex items-center justify-between px-4 py-3 hover:bg-[var(--card-hover)] ${i ? "border-t border-[var(--border)]" : ""}`}>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{sessionTitle(s)}</div>
                      <div className="text-xs text-[var(--muted)]">
                        {new Date(s.startedAt).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
                      </div>
                    </div>
                    <div className="num ml-4 shrink-0 text-right">
                      <div className="text-sm font-semibold">{sets.length} sets</div>
                      <div className="text-xs text-[var(--muted)]">{fmtVolume(vol)} kg</div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
