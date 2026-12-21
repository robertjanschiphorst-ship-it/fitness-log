"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

function volumeComparison(kg: number): { emoji: string; text: string } {
  if (kg < 50)    return { emoji: "🐱", text: "like lifting a cat" };
  if (kg < 200)   return { emoji: "🐕", text: `like lifting ${Math.round(kg / 30)} dogs` };
  if (kg < 600)   return { emoji: "🧍", text: `like lifting ${Math.round(kg / 75)} people` };
  if (kg < 2000)  return { emoji: "🐎", text: `like lifting ${(kg / 450).toFixed(1)} horses` };
  if (kg < 6000)  return { emoji: "🚗", text: `like lifting ${(kg / 1500).toFixed(1)} cars` };
  if (kg < 25000) return { emoji: "🐘", text: `like lifting ${(kg / 5000).toFixed(1)} elephants` };
  if (kg < 80000) return { emoji: "🚌", text: `like lifting ${(kg / 12000).toFixed(1)} double-decker buses` };
  return            { emoji: "🐋", text: `like lifting ${(kg / 150000).toFixed(2)} blue whales` };
}

export function FinishWorkoutButton({
  sessionId,
  alreadyFinished,
  totalVolume,
  totalSets,
  startedAt,
}: {
  sessionId: string;
  alreadyFinished: boolean;
  totalVolume: number;
  totalSets: number;
  startedAt: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [durationMin, setDurationMin] = useState(0);

  if (alreadyFinished) {
    return (
      <span className="flex h-11 items-center rounded-2xl bg-[var(--good-soft)] px-3.5 text-sm font-bold text-[var(--good)]">
        Done ✓
      </span>
    );
  }

  async function handleFinish() {
    setLoading(true);
    const finishedAt = new Date();
    await fetch("/api/sessions/finish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: sessionId }),
    });
    const mins = Math.round((finishedAt.getTime() - new Date(startedAt).getTime()) / 60000);
    setDurationMin(mins);
    setLoading(false);
    setConfirming(false);
    setShowCelebration(true);
  }

  function handleDismiss() {
    setShowCelebration(false);
    router.refresh();
  }

  // Full-screen celebration overlay
  if (showCelebration) {
    const { emoji, text } = volumeComparison(totalVolume);
    const fmtVol = totalVolume >= 1000
      ? `${(totalVolume / 1000).toFixed(1)}k`
      : totalVolume.toFixed(0);

    return (
      <div className="always-dark fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--bg)] px-8">
        {/* Trophy */}
        <div className="text-7xl mb-6">🏆</div>

        <div className="text-center space-y-2 mb-10">
          <div className="text-4xl font-black uppercase tracking-widest text-white">
            Done!
          </div>
          <div className="text-sm text-[var(--text-40)] uppercase tracking-wider">
            Workout complete
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-4 w-full max-w-xs mb-10">
          {[
            { value: `${durationMin}`, label: "min" },
            { value: `${totalSets}`, label: "sets" },
            { value: `${fmtVol} kg`, label: "volume" },
          ].map(({ value, label }) => (
            <div key={label} className="flex flex-col items-center rounded-2xl border border-[var(--border)] bg-[var(--card)] py-4 px-2">
              <div className="num text-xl font-bold text-[var(--accent-text)] leading-none">{value}</div>
              <div className="text-[10px] text-[var(--text-30)] uppercase tracking-wider mt-1">{label}</div>
            </div>
          ))}
        </div>

        {/* Fun comparison */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] px-5 py-4 flex items-center gap-4 w-full max-w-xs mb-12">
          <span className="text-4xl">{emoji}</span>
          <div>
            <div className="text-sm font-bold text-white leading-snug">
              That&apos;s {text}
            </div>
            <div className="text-xs text-[var(--text-30)] mt-0.5">total volume this session</div>
          </div>
        </div>

        <button
          onClick={handleDismiss}
          className="w-full max-w-xs rounded-2xl bg-[var(--accent)] py-4 text-base font-bold text-[#0e0f12] active:scale-95"
        >
          Done
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        onClick={() => setConfirming(true)}
        className="h-11 whitespace-nowrap rounded-2xl border border-[var(--border)] bg-[var(--card)] px-3.5 text-sm font-semibold text-[var(--text)] hover:bg-[var(--card-hover)]"
      >
        Finish
      </button>
      {confirming && (
        <div className="always-dark fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Finish workout">
          <button aria-label="Not yet" className="absolute inset-0 bg-[var(--overlay-dark)]" onClick={() => setConfirming(false)} />
          <div className="relative rounded-t-[28px] border-t border-[var(--border)] bg-[var(--surface)] px-5 pt-3 text-[var(--text)]" style={{ paddingBottom: "max(24px, env(safe-area-inset-bottom))" }}>
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[var(--input-hover)]" aria-hidden="true" />
            <h2 className="text-xl font-bold">Finish this workout?</h2>
            <p className="num mt-1 text-sm text-[var(--muted)]">{totalSets} sets · {totalVolume >= 1000 ? `${(totalVolume / 1000).toFixed(1)}k` : totalVolume.toFixed(0)} kg moved</p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button onClick={() => setConfirming(false)} className="h-12 rounded-2xl bg-[var(--input-bg)] font-semibold">Not yet</button>
              <button onClick={handleFinish} disabled={loading} className="h-12 rounded-2xl bg-[var(--accent)] font-bold text-[#0e0f12] disabled:opacity-50">
                {loading ? "Saving…" : "Finish"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
