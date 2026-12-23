"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { EQUIPMENT_LABEL, EQUIPMENT_ORDER, e1rm, fmtKg, fmtLoad, fmtReps, fmtVolume, weightStep } from "@/lib/training";
import { RestSheet } from "./RestSheet";
import { NoteBox } from "./NoteBox";
import { AddExerciseSheet } from "./AddExerciseSheet";
import { FinishWorkoutButton } from "./FinishWorkoutButton";

export type LoggedSet = { id: string; setNumber: number; reps: number; weightKg: number; rpe: number | null };
export type WorkoutExercise = {
  id: string;
  exerciseId: string;
  name: string;
  equipment: string;
  muscles: string[];
  /** Same movement with other equipment, for the Barbell ⇄ Dumbbell switch */
  variants: { id: string; name: string; equipment: string }[];
  targetSets: number;
  repRangeMin: number;
  repRangeMax: number;
  sets: LoggedSet[];
  prev: { date: string; sets: { reps: number; weightKg: number; rpe: number | null }[] } | null;
  prevBestE1rm: number | null;
  /** Advice for this workout; it sets the starting weight and reps */
  coach: { weightKg: number; maxWeightKg: number; reps: number; maxRpe: number; note: string } | null;
  /** Claude's reason for an exercise you've never done, so without a planned weight */
  firstTime: string | null;
  allTimePrKg: number | null;
  /** What the user wrote about this exercise, now and the last time they wrote something */
  note: string;
  lastNote: { date: string; note: string } | null;
  defaultWeight: number;
  defaultReps: number;
};
export type LibraryExercise = { id: string; name: string; equipment: string; muscles: string[] };

type RestState = {
  setId: string;
  exerciseId: string;
  weight: number;
  reps: number;
  setNumber: number;
  startedAt: number;
};

const rated = (rpe: number | null | undefined) => (rpe != null && rpe > 0 ? rpe : null);

function useElapsed(startedAt: string, finishedAt: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (finishedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [finishedAt]);
  const end = finishedAt ? new Date(finishedAt).getTime() : now;
  const secs = Math.max(0, Math.floor((end - new Date(startedAt).getTime()) / 1000));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export function WorkoutView({
  sessionId,
  title,
  startedAt,
  finishedAt,
  exercises,
  library,
  oftenIds,
}: {
  sessionId: string;
  title: string;
  startedAt: string;
  finishedAt: string | null;
  exercises: WorkoutExercise[];
  library: LibraryExercise[];
  oftenIds: string[];
}) {
  const router = useRouter();
  const elapsedClock = useElapsed(startedAt, finishedAt);
  // Imported workouts (e.g. LiftRep) have no recorded duration: show the date instead
  const noDuration = !!finishedAt && new Date(finishedAt).getTime() === new Date(startedAt).getTime();
  const elapsed = noDuration
    ? new Date(startedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : elapsedClock;
  const firstOpen = exercises.find((e) => e.sets.length < e.targetSets)?.id ?? exercises[0]?.id ?? null;
  const [openId, setOpenId] = useState<string | null>(firstOpen);
  const [rest, setRest] = useState<RestState | null>(null);
  const [adding, setAdding] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({}); // typed on this screen, so it survives closing an exercise
  const [openNewFrom, setOpenNewFrom] = useState<number | null>(null);

  // After adding exercises, open the first new one once the refreshed list arrives
  const [prevCount, setPrevCount] = useState(exercises.length);
  if (exercises.length !== prevCount) {
    setPrevCount(exercises.length);
    if (openNewFrom != null && exercises.length > openNewFrom) {
      setOpenId(exercises[openNewFrom].id);
      setOpenNewFrom(null);
    }
  }

  const totalSets = exercises.reduce((n, e) => n + e.sets.length, 0);
  const totalVolume = exercises.flatMap((e) => e.sets).reduce((v, s) => v + s.reps * s.weightKg, 0);
  const openIndex = exercises.findIndex((e) => e.id === openId);

  function afterRest() {
    const r = rest;
    setRest(null);
    if (!r) return;
    const ex = exercises.find((e) => e.id === r.exerciseId);
    // Move on automatically once the target sets are done
    if (ex && ex.sets.length >= ex.targetSets) {
      const next = exercises.find((e) => e.id !== ex.id && e.sets.length < e.targetSets);
      if (next) setOpenId(next.id);
    }
  }

  const restExercise = rest ? exercises.find((e) => e.id === rest.exerciseId) ?? null : null;
  const upNext = useMemo(() => {
    if (!rest || !restExercise) return null;
    const done = Math.max(restExercise.sets.length, rest.setNumber);
    if (done < restExercise.targetSets) {
      return { title: `${restExercise.name} · set ${done + 1}`, detail: `${fmtLoad(rest.weight)} × ${rest.reps}` };
    }
    const next = exercises.find((e) => e.id !== restExercise.id && e.sets.length < e.targetSets);
    if (!next) return null;
    return {
      title: next.name,
      detail: `${next.targetSets} × ${fmtReps(next.repRangeMin, next.repRangeMax)}${next.coach ? ` · plan ${fmtLoad(next.coach.weightKg)} × ${next.coach.reps}` : next.prev ? ` · last time ${fmtLoad(next.defaultWeight)}` : ""}`,
    };
  }, [rest, restExercise, exercises]);

  return (
    <main className="min-h-screen pb-10">
      <div className="mx-auto max-w-xl">
        {/* Top bar */}
        <div className="sticky top-0 z-20 bg-[var(--bg)]/95 backdrop-blur px-4 pt-3 pb-3">
          <div className="flex items-center justify-between gap-2">
            <Link href="/" aria-label="Back to home" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--text)]">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
            </Link>
            <div className="min-w-0 text-center">
              <div className="truncate text-[15px] font-semibold">{title}</div>
              <div className="num text-[13px] text-[var(--muted)]" suppressHydrationWarning>
                {elapsed}
                {exercises.length > 0 && openIndex >= 0 ? ` · exercise ${openIndex + 1} of ${exercises.length}` : ""}
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              {!finishedAt && (
                <button
                  onClick={() => setAdding(true)}
                  aria-label="Add an exercise to this workout"
                  className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-text)]"
                >
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                </button>
              )}
              <FinishWorkoutButton
                sessionId={sessionId}
                alreadyFinished={!!finishedAt}
                totalVolume={totalVolume}
                totalSets={totalSets}
                startedAt={startedAt}
              />
            </div>
          </div>
          {exercises.length > 0 && (
            <div className="mt-3 grid gap-1" style={{ gridTemplateColumns: `repeat(${exercises.length}, minmax(0, 1fr))` }} aria-hidden="true">
              {exercises.map((e) => {
                const pct = Math.min(1, e.sets.length / Math.max(1, e.targetSets)) * 100;
                return (
                  <div key={e.id} className="h-1 overflow-hidden rounded-full bg-[var(--input-bg)]">
                    <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-3 px-4 pt-1">
          {finishedAt && totalSets > 0 && (
            <div className="rounded-3xl border border-[var(--good-line)] bg-[var(--good-soft)] p-4">
              <div className="text-sm font-bold text-[var(--good)]">Workout complete</div>
              <div className="num mt-1 text-[var(--good-text)]" suppressHydrationWarning>
                {elapsed} · {totalSets} sets · {fmtVolume(totalVolume)} kg moved
              </div>
            </div>
          )}

          {exercises.length === 0 && (
            <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-8 text-center">
              <p className="text-[var(--muted)]">No exercises yet.</p>
              {!finishedAt && (
                <button onClick={() => setAdding(true)} className="mt-3 h-11 rounded-2xl bg-[var(--accent)] px-5 font-bold text-[#0e0f12]">
                  Add an exercise
                </button>
              )}
            </div>
          )}

          {exercises.map((ex) =>
            ex.id === openId ? (
              <ExerciseCard
                key={`${ex.id}-${ex.exerciseId}`}
                ex={ex}
                finished={!!finishedAt}
                note={notes[ex.id] ?? ex.note}
                onNote={(n) => setNotes((all) => ({ ...all, [ex.id]: n }))}
                onLogged={(r) => {
                  setRest(r);
                  router.refresh();
                }}
                onCollapse={() => setOpenId(null)}
                onSwapped={() => router.refresh()}
              />
            ) : (
              <CollapsedExercise key={ex.id} ex={ex} hasNote={(notes[ex.id] ?? ex.note).trim() !== ""} onOpen={() => setOpenId(ex.id)} />
            )
          )}

          {!finishedAt && exercises.length > 0 && (
            <button
              onClick={() => setAdding(true)}
              className="h-12 w-full rounded-2xl border border-dashed border-[var(--text-25)] text-sm font-semibold text-[var(--text-70)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
            >
              + Add exercise
            </button>
          )}
        </div>
      </div>

      {rest && restExercise && (
        <RestSheet
          key={rest.setId}
          setId={rest.setId}
          startedAt={rest.startedAt}
          weight={rest.weight}
          reps={rest.reps}
          setNumber={rest.setNumber}
          targetSets={restExercise.targetSets}
          repRangeMax={restExercise.repRangeMax}
          stepKg={weightStep(restExercise.equipment)}
          coach={restExercise.coach}
          priorSets={restExercise.sets}
          upNext={upNext}
          onDone={afterRest}
        />
      )}

      {adding && (
        <AddExerciseSheet
          sessionId={sessionId}
          title={title}
          library={library}
          oftenIds={oftenIds}
          inWorkout={exercises.map((e) => e.exerciseId)}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            setOpenNewFrom(exercises.length);
            router.refresh();
          }}
        />
      )}
    </main>
  );
}

function CollapsedExercise({ ex, hasNote, onOpen }: { ex: WorkoutExercise; hasNote: boolean; onOpen: () => void }) {
  const done = ex.sets.length >= ex.targetSets;
  const top = ex.sets.length ? Math.max(...ex.sets.map((s) => s.weightKg)) : null;
  return (
    <button
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-3xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-left hover:bg-[var(--card-hover)]"
    >
      <span
        className={`num flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
          done ? "bg-[var(--good-soft)] text-[var(--good)]" : "bg-[var(--input-bg)] text-[var(--muted)]"
        }`}
        aria-hidden="true"
      >
        {done ? "✓" : `${ex.sets.length}/${ex.targetSets}`}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{ex.name}</span>
        <span className="num block text-[13px] text-[var(--muted)]">
          {ex.sets.length ? `${ex.sets.length} of ${ex.targetSets} sets · ${top ? `top ${fmtLoad(top)}` : "bodyweight"}` : ex.coach ? `Plan: ${ex.targetSets} × ${ex.coach.reps} at ${fmtLoad(ex.coach.weightKg)}` : `${ex.targetSets} × ${fmtReps(ex.repRangeMin, ex.repRangeMax)}`}
          {hasNote ? " · note" : ""}
        </span>
      </span>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-[var(--muted)]"><path d="M6 9l6 6 6-6" /></svg>
    </button>
  );
}

function Stepper({
  label,
  value,
  unit,
  onChange,
  step,
  min,
  decimal,
}: {
  label: string;
  value: number;
  unit?: string;
  onChange: (v: number) => void;
  step: number;
  min: number;
  decimal?: boolean;
}) {
  const id = `stepper-${label}`;
  return (
    <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-3">
      <label htmlFor={id} className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
        {label}
      </label>
      <div className="mb-2.5 mt-1 flex items-baseline gap-1">
        <input
          id={id}
          type="number"
          inputMode={decimal ? "decimal" : "numeric"}
          value={Number.isNaN(value) ? "" : value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
          className="num w-full min-w-0 bg-transparent text-[40px] font-bold leading-none text-[var(--text)] outline-none"
        />
        {unit && <span className="text-base text-[var(--muted)]">{unit}</span>}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          aria-label={`${label}: ${step} less`}
          onClick={() => onChange(Math.max(min, Math.round(((Number.isNaN(value) ? 0 : value) - step) * 100) / 100))}
          className="h-11 flex-1 rounded-xl bg-[var(--input-bg)] text-2xl text-[var(--text)] active:scale-95"
        >
          −
        </button>
        <button
          type="button"
          aria-label={`${label}: ${step} more`}
          onClick={() => onChange(Math.round(((Number.isNaN(value) ? 0 : value) + step) * 100) / 100)}
          className="h-11 flex-1 rounded-xl bg-[var(--input-bg)] text-2xl text-[var(--text)] active:scale-95"
        >
          +
        </button>
      </div>
    </div>
  );
}

function ExerciseCard({
  ex,
  finished,
  note,
  onNote,
  onLogged,
  onCollapse,
  onSwapped,
}: {
  ex: WorkoutExercise;
  finished: boolean;
  note: string;
  onNote: (note: string) => void;
  onLogged: (r: RestState) => void;
  onCollapse: () => void;
  onSwapped: () => void;
}) {
  const [swapping, setSwapping] = useState<string | null>(null);
  async function swapTo(exerciseId: string) {
    if (swapping) return;
    setSwapping(exerciseId);
    setError(null);
    try {
      const res = await fetch("/api/sessions/swap-exercise", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionExerciseId: ex.id, exerciseId }),
      });
      if (!res.ok) throw new Error("Could not switch the exercise");
      onSwapped();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not switch the exercise");
      setSwapping(null);
    }
  }
  const last = ex.sets[ex.sets.length - 1];
  const [weight, setWeight] = useState<number>(last?.weightKg ?? ex.defaultWeight);
  const [reps, setReps] = useState<number>(last?.reps ?? ex.defaultReps);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const step = weightStep(ex.equipment);
  const targetMet = ex.sets.length >= ex.targetSets;
  const valid = !Number.isNaN(weight) && !Number.isNaN(reps) && reps > 0 && weight >= 0;

  const insight = useMemo(() => {
    const all = ex.sets;
    if (ex.coach) return null; // the plan card replaces the automatic tips
    if (all.length && all.every((s) => s.reps >= ex.repRangeMax && (rated(s.rpe) ?? 0) < 8)) {
      return `Every set hit ${ex.repRangeMax} reps. Next time try ${fmtKg(Math.max(...all.map((s) => s.weightKg)) + step)} kg.`;
    }
    const lastSet = all[all.length - 1];
    if (lastSet && lastSet.reps >= ex.repRangeMax && (rated(lastSet.rpe) ?? 0) >= 9) {
      return "Top of the range but close to your limit. Keep this weight for now.";
    }
    if (!valid) return null;
    const now = Math.round(e1rm(weight, reps));
    if (!now) return null;
    if (ex.allTimePrKg != null && weight > ex.allTimePrKg) return `${fmtKg(weight)} kg would be a new personal record (best so far ${fmtKg(ex.allTimePrKg)} kg).`;
    if (ex.prevBestE1rm) {
      const diff = now - Math.round(ex.prevBestE1rm);
      if (diff > 0) return `Estimated max ${now} kg — up ${diff} kg on last session.`;
      if (diff === 0) return `Estimated max ${now} kg — same as last session.`;
      return `Estimated max ${now} kg (last session ${Math.round(ex.prevBestE1rm)} kg).`;
    }
    return `Estimated max ${now} kg.`;
  }, [ex, weight, reps, step, valid]);

  async function logSet() {
    if (!valid || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/sets/add", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionExerciseId: ex.id, reps, weightKg: weight }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.id) throw new Error(data.error ?? "Could not save the set");
      onLogged({ setId: data.id, exerciseId: ex.id, weight, reps, setNumber: ex.sets.length + 1, startedAt: Date.now() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the set");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-[28px] border border-[var(--border)] bg-[var(--surface)] p-4" aria-label={ex.name}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="display text-[26px] font-bold leading-tight">{ex.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {ex.muscles.map((m, i) => (
              <span
                key={m}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  i === 0 ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-[var(--input-bg)] text-[var(--text-70)]"
                }`}
              >
                {m}
              </span>
            ))}
            <span className="ml-1 text-[13px] text-[var(--muted)]">
              Target {ex.targetSets} × {fmtReps(ex.repRangeMin, ex.repRangeMax)}
            </span>
          </div>
          {ex.variants.length > 0 && !finished && (
            <div role="radiogroup" aria-label="Equipment" className="mt-3 inline-flex rounded-full bg-[var(--input-bg)] p-1">
              {[{ id: ex.exerciseId, name: ex.name, equipment: ex.equipment }, ...ex.variants]
                .sort((a, b) => EQUIPMENT_ORDER.indexOf(a.equipment) - EQUIPMENT_ORDER.indexOf(b.equipment))
                .map((v) => {
                const on = v.id === ex.exerciseId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${EQUIPMENT_LABEL[v.equipment] ?? v.equipment}: ${v.name}`}
                    disabled={on || !!swapping}
                    onClick={() => swapTo(v.id)}
                    className={`min-h-9 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold transition-colors ${
                      on ? "bg-[var(--accent)] text-white" : "text-[var(--text-70)] hover:text-[var(--foreground)]"
                    } ${swapping === v.id ? "opacity-60" : ""}`}
                  >
                    {EQUIPMENT_LABEL[v.equipment] ?? v.equipment}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <button onClick={onCollapse} aria-label={`Collapse ${ex.name}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[var(--muted)] hover:bg-[var(--card)]">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 15l-6-6-6 6" /></svg>
        </button>
      </div>

      {ex.coach && (
        <div className="rounded-3xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--accent-text)]">Plan for this workout</div>
          <div className="num mt-1 text-[17px] font-bold">
            {ex.targetSets} × {ex.coach.reps} at {ex.coach.maxWeightKg > ex.coach.weightKg ? `${fmtKg(ex.coach.weightKg)}–${fmtKg(ex.coach.maxWeightKg)} kg` : fmtLoad(ex.coach.weightKg)} · stop at RPE {ex.coach.maxRpe}
          </div>
          <p className="mt-1 text-sm leading-snug text-[var(--text-70)]">{ex.coach.note}</p>
        </div>
      )}

      {ex.firstTime && !finished && (
        <div className="rounded-3xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--accent-text)]">New for you</div>
          <p className="mt-1 text-[15px] font-semibold leading-snug">Start light and find a weight that leaves about 3 reps in the tank.</p>
          <p className="mt-1 text-sm leading-snug text-[var(--text-70)]">{ex.firstTime}</p>
        </div>
      )}

      {(ex.sets.length > 0 || !finished) && (
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-1.5">
          {ex.sets.map((s, i) => (
            <div key={s.id} className={`flex h-10 items-center gap-3 ${i < ex.sets.length - 1 || !finished ? "border-b border-[var(--border)]" : ""}`}>
              <span className="num flex h-[22px] w-[22px] items-center justify-center rounded-md bg-[var(--good-soft)] text-xs font-bold text-[var(--good)]">{s.setNumber}</span>
              <span className="num flex-1 font-semibold">
                {fmtLoad(s.weightKg)} × {s.reps}
                {ex.allTimePrKg != null && s.weightKg > ex.allTimePrKg && <span className="ml-2 text-xs font-bold text-[var(--accent-text)]">PR</span>}
              </span>
              <span className="text-[13px] text-[var(--muted)]">{rated(s.rpe) ? `RPE ${s.rpe}` : ""}</span>
            </div>
          ))}
          {!finished && (
            <div className="flex h-10 items-center gap-3">
              <span className="num flex h-[22px] w-[22px] items-center justify-center rounded-md bg-[var(--accent)] text-xs font-bold text-[#0e0f12]">{ex.sets.length + 1}</span>
              <span className="num flex-1 font-semibold text-[var(--accent-text)]">{valid ? `${fmtLoad(weight)} × ${reps}` : "—"}</span>
              <span className="text-[13px] text-[var(--muted)]">{targetMet ? "extra set" : "now"}</span>
            </div>
          )}
        </div>
      )}

      {!finished && (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <Stepper label="Weight" unit="kg" value={weight} onChange={setWeight} step={step} min={0} decimal />
            <Stepper label="Reps" value={reps} onChange={setReps} step={1} min={1} />
          </div>

          {ex.prev && (
            <div className="flex items-start gap-2.5 px-0.5 text-[13px] text-[var(--muted)]">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="mt-px shrink-0"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
              <span>
                Last time, {new Date(ex.prev.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}:{" "}
                <span className="num text-[var(--text-70)]">{ex.prev.sets.every((s) => s.weightKg === 0) ? `bodyweight × ${ex.prev.sets.map((s) => s.reps).join(", ")}` : ex.prev.sets.map((s) => `${fmtKg(s.weightKg)} × ${s.reps}`).join(" · ")}</span>
              </span>
            </div>
          )}

          {insight && (
            <div className="flex items-start gap-3 rounded-3xl border border-[var(--good-line)] bg-[var(--good-soft)] px-3.5 py-3">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-px shrink-0 text-[var(--good)]"><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg>
              <p className="text-sm leading-snug text-[var(--good-text)]">{insight}</p>
            </div>
          )}

          {error && <p className="text-sm text-[var(--warn)]" role="alert">{error}</p>}

          <button
            onClick={logSet}
            disabled={!valid || saving}
            className={`h-[60px] w-full rounded-3xl text-[17px] font-bold transition-transform active:scale-[0.98] disabled:opacity-50 ${
              targetMet ? "bg-[var(--input-bg)] text-[var(--text)]" : "bg-[var(--accent)] text-[#0e0f12]"
            }`}
          >
            {saving ? "Saving…" : targetMet ? "+ Log extra set" : `Log set ${ex.sets.length + 1} of ${ex.targetSets}`}
          </button>
        </>
      )}

      <NoteBox sessionExerciseId={ex.id} value={note} stored={ex.note} last={ex.lastNote} onChange={onNote} />
    </section>
  );
}
