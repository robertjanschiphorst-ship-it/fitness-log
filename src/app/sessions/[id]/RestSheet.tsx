"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fmtKg, fmtLoad, RPE_MEANING } from "@/lib/training";

const RADIUS = 104;
const CIRC = 2 * Math.PI * RADIUS;

/** Full-screen rest timer with the optional "how hard was that set?" question on the same screen. */
export function RestSheet({
  setId,
  startedAt,
  weight,
  reps,
  setNumber,
  targetSets,
  repRangeMax,
  stepKg,
  coach,
  upNext,
  onDone,
}: {
  setId: string;
  startedAt: number;
  weight: number;
  reps: number;
  setNumber: number;
  targetSets: number;
  repRangeMax: number;
  stepKg: number;
  coach: { maxWeightKg: number; maxRpe: number } | null;
  priorSets: { reps: number; weightKg: number; rpe: number | null }[];
  upNext: { title: string; detail: string } | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [total, setTotal] = useState(90);
  const [now, setNow] = useState(() => Date.now());
  const [rpe, setRpe] = useState<number | null>(null);

  const remaining = Math.max(0, total - Math.floor((now - startedAt) / 1000));

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (remaining > 0) return;
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
    onDone();
  }, [remaining, onDone]);

  async function pick(value: number) {
    const next = rpe === value ? null : value;
    setRpe(next);
    await fetch("/api/sets/rpe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ setId, rpe: next ?? 0 }),
    });
    router.refresh();
  }

  const lastSetOfExercise = setNumber >= targetSets;
  let advice = "Tap how hard it felt and you’ll get advice for your next set.";
  if (rpe != null && coach) {
    if (rpe > coach.maxRpe) {
      advice = lastSetOfExercise
        ? `Harder than the plan (RPE ${coach.maxRpe}). Don’t add weight next time.`
        : `Harder than the plan (RPE ${coach.maxRpe}). Take ${fmtKg(Math.max(0, weight - 2 * stepKg))} kg for the next set.`;
    } else if (!lastSetOfExercise && rpe < coach.maxRpe && weight + stepKg <= coach.maxWeightKg) {
      advice = `Room to spare. You could go up to ${fmtKg(weight + stepKg)} kg for the next one.`;
    } else {
      advice = lastSetOfExercise ? "Right on plan." : `Right on plan. Repeat ${fmtLoad(weight)} × ${reps}.`;
    }
  } else if (rpe != null) {
    if (reps >= repRangeMax && rpe <= 7) {
      advice = lastSetOfExercise
        ? `Top of the range with reps to spare. Next time try ${fmtKg(weight + stepKg)} kg.`
        : `Strong set. You could go up to ${fmtKg(weight + stepKg)} kg for the next one.`;
    } else if (rpe >= 9) {
      advice = `Close to your limit. Stay at ${fmtLoad(weight)} — or do a rep less — next set.`;
    } else if (rpe <= 6) {
      advice = `Felt easy. Aim for more reps, or add ${fmtKg(stepKg)} kg.`;
    } else {
      advice = `Good working set. Repeat ${fmtLoad(weight)} × ${reps}.`;
    }
  }

  const mm = Math.floor(remaining / 60);
  const ss = String(remaining % 60).padStart(2, "0");
  const totalLabel = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rest timer"
      className="always-dark fixed inset-0 z-50 overflow-y-auto bg-[var(--bg)] text-[var(--text)]"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex min-h-full max-w-md flex-col gap-4 px-4 pb-5 pt-5">
        <div className="flex items-center justify-between">
          <div className="text-[13px] text-[var(--muted)]">
            Set {setNumber} logged · <span className="num text-[var(--text)]">{fmtLoad(weight)} × {reps}</span>
          </div>
          {lastSetOfExercise && (
            <div className="rounded-full bg-[var(--good-soft)] px-2.5 py-1 text-xs font-bold text-[var(--good)]">All sets done</div>
          )}
        </div>

        <div className="flex flex-col items-center pt-1">
          <div className="relative h-[232px] w-[232px]">
            <svg aria-hidden="true" width="232" height="232" viewBox="0 0 232 232" className="-rotate-90">
              <circle cx="116" cy="116" r={RADIUS} fill="none" stroke="var(--input-bg)" strokeWidth="10" />
              <circle
                cx="116" cy="116" r={RADIUS} fill="none" stroke="var(--accent)" strokeWidth="10" strokeLinecap="round"
                strokeDasharray={CIRC}
                strokeDashoffset={CIRC * (1 - remaining / total)}
                style={{ transition: "stroke-dashoffset 0.25s linear" }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center" role="timer" aria-live="off">
              <div className="text-[13px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Rest</div>
              <div className="num text-[64px] font-bold leading-none">{mm}:{ss}</div>
              <div className="num mt-1.5 text-[13px] text-[var(--muted)]">of {totalLabel}</div>
            </div>
          </div>
          <div className="mt-4 flex gap-2.5">
            <button onClick={() => setTotal((t) => Math.max(15, t - 15))} className="h-11 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 text-[15px] font-semibold">−15 s</button>
            <button onClick={() => setTotal((t) => t + 15)} className="h-11 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 text-[15px] font-semibold">+15 s</button>
            <button onClick={onDone} className="h-11 rounded-2xl bg-[var(--input-bg)] px-4 text-[15px] font-semibold">Skip</button>
          </div>
        </div>

        <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[17px] font-bold">How hard was that set?</h2>
            <span className="text-xs text-[var(--muted)]">optional</span>
          </div>
          <div className="mt-3 grid grid-cols-6 gap-2">
            {[5, 6, 7, 8, 9, 10].map((n) => (
              <button
                key={n}
                onClick={() => pick(n)}
                aria-pressed={rpe === n}
                aria-label={`RPE ${n}: ${RPE_MEANING[n]}`}
                className={`num h-[52px] rounded-2xl text-xl font-bold active:scale-95 ${
                  rpe === n ? "bg-[var(--accent)] text-[#0e0f12]" : "border border-[var(--border)] bg-[var(--input-bg)] text-[var(--text)]"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="mt-3 min-h-5 text-sm text-[var(--text-70)]">{rpe != null ? RPE_MEANING[rpe] : "Higher number = harder. 10 means nothing left."}</div>
        </div>

        <div className="flex items-start gap-3 rounded-3xl border border-[var(--good-line)] bg-[var(--good-soft)] px-3.5 py-3">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="mt-px shrink-0 text-[var(--good)]"><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /><circle cx="12" cy="12" r="4" /></svg>
          <p className="text-sm leading-snug text-[var(--good-text)]">{advice}</p>
        </div>

        <div className="flex-1" />

        {upNext ? (
          <div className="flex items-center gap-3 rounded-3xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Up next</div>
              <div className="mt-0.5 truncate font-semibold">{upNext.title}</div>
              <div className="num mt-0.5 text-[13px] text-[var(--muted)]">{upNext.detail}</div>
            </div>
            <button onClick={onDone} className="h-12 shrink-0 rounded-2xl bg-[var(--accent)] px-5 text-[15px] font-bold text-[#0e0f12]">Start</button>
          </div>
        ) : (
          <button onClick={onDone} className="h-12 rounded-2xl bg-[var(--accent)] text-[15px] font-bold text-[#0e0f12]">Back to workout</button>
        )}
      </div>
    </div>
  );
}
