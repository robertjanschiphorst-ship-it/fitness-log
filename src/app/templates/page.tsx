import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { DeleteTemplateButton } from "./DeleteTemplateButton";
import { requireUser } from "@/lib/user";
import { isConnected, maySuggest } from "@/lib/connector";
import { IdeaLinks } from "@/components/IdeaLinks";
import { AskClaude } from "./AskClaude";

export const dynamic = 'force-dynamic';

export default async function TemplatesPage() {
  const userId = await requireUser();

  const [templates, connected, suggesting] = await Promise.all([
    prisma.workoutTemplate.findMany({ where: { userId }, orderBy: { name: "asc" }, include: { exercises: true } }),
    isConnected(userId),
    maySuggest(userId),
  ]);

  return (
    <main className="min-h-screen px-4 pb-6 pt-5">
      <div className="mx-auto max-w-xl space-y-4">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="display text-[30px] font-bold leading-tight">Train</h1>
          </div>
          <Link
            className="flex h-11 items-center rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 text-sm font-semibold hover:bg-[var(--card-hover)]"
            href="/templates/new"
          >
            + New routine
          </Link>
        </header>

        {connected && suggesting ? (
          <AskClaude />
        ) : (
          <Link href="/connect/claude" className="block rounded-3xl border border-[var(--border)] bg-[var(--card)] px-4 py-3.5 hover:bg-[var(--card-hover)]">
            <span className="block font-semibold">New workouts from Claude</span>
            <span className="block text-[13px] text-[var(--muted)]">{connected ? "Switch on workout suggestions to use this" : "Connect Claude to use this"}</span>
          </Link>
        )}
        <IdeaLinks userId={userId} />

        <h2 className="px-1 pt-2 text-[17px] font-bold">Your routines</h2>

        {templates.length === 0 ? (
          <div className="rounded-xl border border-[var(--border)] p-10 text-center">
            <p className="text-[var(--text-40)]">No routines yet.</p>
            <Link href="/templates/new" className="mt-3 inline-block text-sm text-orange-500 hover:text-orange-400">
              Create your first routine →
            </Link>
          </div>
        ) : (
          <ul className="space-y-2">
            {templates.map((t) => (
              <li key={t.id} className="group rounded-3xl border border-[var(--border)] bg-[var(--card)] hover:border-orange-500/30 transition-all">
                <div className="flex items-center gap-4 p-4">
                  <div className="w-1 self-stretch rounded-full bg-orange-500/50 group-hover:bg-orange-500 transition-colors shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold truncate">{t.name}</div>
                    <div className="text-xs text-[var(--text-40)] mt-0.5 uppercase tracking-wide">
                      {t.templateType.charAt(0) + t.templateType.slice(1).toLowerCase()} · {t.exercises.length} exercise{t.exercises.length !== 1 ? "s" : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <DeleteTemplateButton id={t.id} />
                    <Link
                      href={`/templates/${t.id}`}
                      className="rounded-lg bg-[var(--input-bg)] px-3 py-1.5 text-xs font-medium hover:bg-orange-500/20 hover:text-orange-400 transition-all"
                    >
                      Open →
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
