import Link from "next/link";
import { waitingIdeas } from "@/lib/ideas";

/** Workouts from Claude that wait for an answer. Shows nothing when there are none. */
export async function IdeaLinks({ userId }: { userId: string }) {
  const ideas = await waitingIdeas(userId);
  return ideas.map((i) => (
    <Link key={i.id} href={`/ideas/${i.id}`} className="flex min-h-14 items-center justify-between gap-3 rounded-3xl border border-[var(--good-line)] bg-[var(--card)] px-4 py-3 hover:bg-[var(--card-hover)]">
      <span className="min-w-0">
        <span className="block truncate font-semibold">{i.title}</span>
        <span className="block text-[13px] text-[var(--muted)]">New workout from Claude · {i.minutes} min</span>
      </span>
      <span className="shrink-0 rounded-full bg-[var(--good-soft)] px-2.5 py-1 text-xs font-bold text-[var(--good)]">New</span>
    </Link>
  ));
}
