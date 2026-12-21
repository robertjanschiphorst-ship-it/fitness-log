"use client";

import { useMemo, useState } from "react";
import { EQUIPMENT_LABEL, PICKER_GROUPS } from "@/lib/training";
import type { LibraryExercise } from "./WorkoutView";

const ALL_MUSCLES = ["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Quads", "Hamstrings", "Glutes", "Calves", "Core", "Forearms", "Traps"];

/** Bottom sheet: search the exercise library and add one or more exercises to the running workout. */
export function AddExerciseSheet({
  sessionId,
  title,
  library,
  oftenIds,
  inWorkout,
  onClose,
  onAdded,
}: {
  sessionId: string;
  title: string;
  library: LibraryExercise[];
  oftenIds: string[];
  inWorkout: string[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string>(oftenIds.length ? "Suggested" : "All");
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const groups = [...(oftenIds.length ? ["Suggested"] : []), "All", ...PICKER_GROUPS.map((g) => g.name)];

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s) {
      const words = s.split(/\s+/);
      return library.filter((e) => {
        const hay = `${e.name} ${e.muscles.join(" ")} ${EQUIPMENT_LABEL[e.equipment] ?? ""}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      });
    }
    if (group === "Suggested") return oftenIds.map((id) => library.find((e) => e.id === id)).filter(Boolean) as LibraryExercise[];
    if (group === "All") return library;
    const muscles = PICKER_GROUPS.find((g) => g.name === group)?.muscles ?? [];
    return library.filter((e) => muscles.includes(e.muscles[0] ?? ""));
  }, [q, group, library, oftenIds]);

  function toggle(id: string) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  async function add(ids: string[]) {
    if (!ids.length) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/sessions/add-exercises", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId, exerciseIds: ids }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not add");
      onAdded();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add");
      setSaving(false);
    }
  }

  return (
    <div className="always-dark fixed inset-0 z-50 flex flex-col justify-end text-[var(--text)]" role="dialog" aria-modal="true" aria-label="Add exercise">
      <button aria-label="Close" className="absolute inset-0 bg-[var(--overlay-dark)]" onClick={onClose} />
      <div className="relative mx-auto flex h-[88vh] w-full max-w-xl flex-col rounded-t-[26px] border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[var(--input-hover)]" aria-hidden="true" />

        <div className="flex items-center justify-between px-4 pt-2.5">
          <div>
            <h2 className="text-xl font-bold">{creating ? "Create your own" : "Add exercise"}</h2>
            <div className="text-[13px] text-[var(--muted)]">
              to {title} · <span className="num">{library.length}</span> in library
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--input-bg)]">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {creating ? (
          <CreateExercise initialName={q} saving={saving} onCancel={() => setCreating(false)} onCreated={(id) => add([id])} setSaving={setSaving} />
        ) : (
          <>
            <div className="px-4 pt-3.5">
              <label className="flex h-12 items-center gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--input-bg)] px-3.5">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-[var(--muted)]"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
                <span className="sr-only">Search exercises</span>
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search, e.g. lateral, curl, plank"
                  className="min-w-0 flex-1 bg-transparent text-base text-[var(--text)] outline-none placeholder:text-[var(--muted)]"
                />
              </label>
            </div>

            {!q && (
              <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 pt-3">
                {groups.map((g) => (
                  <button
                    key={g}
                    onClick={() => setGroup(g)}
                    aria-pressed={g === group}
                    className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold ${
                      g === group ? "bg-[var(--text)] text-[var(--bg)]" : "border border-[var(--border)] bg-[var(--input-bg)] text-[var(--text-70)]"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-1.5">
              {group === "Suggested" && !q && (
                <div className="mb-1 mt-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">You do these often</div>
              )}
              {rows.map((e) => {
                const isPicked = picked.includes(e.id);
                const already = inWorkout.includes(e.id);
                return (
                  <div key={e.id} className="flex items-center gap-3 border-b border-[var(--border)] py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{e.name}</div>
                      <div className="text-[13px] text-[var(--muted)]">
                        {[e.muscles.slice(0, 3).join(" · "), EQUIPMENT_LABEL[e.equipment]].filter(Boolean).join(" · ")}
                        {already ? " · already in workout" : ""}
                      </div>
                    </div>
                    <button
                      onClick={() => toggle(e.id)}
                      aria-pressed={isPicked}
                      aria-label={`${isPicked ? "Remove" : "Add"} ${e.name}`}
                      className={`h-10 min-w-16 rounded-xl px-3 text-sm font-bold ${
                        isPicked ? "bg-[var(--good-soft)] text-[var(--good)]" : "bg-[var(--input-bg)] text-[var(--text)]"
                      }`}
                    >
                      {isPicked ? "Added" : "Add"}
                    </button>
                  </div>
                );
              })}
              {rows.length === 0 && <p className="py-6 text-center text-sm text-[var(--muted)]">No match in the library.</p>}
            </div>

            <div className="flex flex-col gap-2.5 border-t border-[var(--border)] px-4 pt-3" style={{ paddingBottom: "max(20px, env(safe-area-inset-bottom))" }}>
              {error && <p className="text-sm text-[var(--warn)]" role="alert">{error}</p>}
              {picked.length > 0 && (
                <button onClick={() => add(picked)} disabled={saving} className="h-[52px] rounded-2xl bg-[var(--accent)] text-base font-bold text-[#0e0f12] disabled:opacity-50">
                  {saving ? "Adding…" : picked.length === 1 ? "Add 1 exercise" : `Add ${picked.length} exercises`}
                </button>
              )}
              <button onClick={() => setCreating(true)} className="h-11 rounded-2xl border border-dashed border-[var(--text-25)] text-sm font-semibold text-[var(--text-70)]">
                + Can’t find it? Create your own exercise
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function CreateExercise({
  initialName,
  saving,
  setSaving,
  onCancel,
  onCreated,
}: {
  initialName: string;
  saving: boolean;
  setSaving: (v: boolean) => void;
  onCancel: () => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [equipment, setEquipment] = useState("DUMBBELL");
  const [muscles, setMuscles] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    const res = await fetch("/api/exercises/create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, equipment, muscles }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.id) {
      setError(data.error ?? "Could not create the exercise");
      setSaving(false);
      return;
    }
    onCreated(data.id);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pt-4">
        <div>
          <label htmlFor="new-ex-name" className="text-sm font-semibold">Name</label>
          <input
            id="new-ex-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Cable Y-Raise"
            className="mt-1.5 h-12 w-full rounded-2xl border border-[var(--border)] bg-[var(--input-bg)] px-3.5 text-base outline-none focus:border-[var(--accent)]"
          />
        </div>
        <fieldset>
          <legend className="text-sm font-semibold">Equipment</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(EQUIPMENT_LABEL).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setEquipment(k)} aria-pressed={equipment === k}
                className={`h-10 rounded-full px-3.5 text-sm font-semibold ${equipment === k ? "bg-[var(--text)] text-[var(--bg)]" : "border border-[var(--border)] bg-[var(--input-bg)] text-[var(--text-70)]"}`}>
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold">Muscles worked <span className="font-normal text-[var(--muted)]">(main one first)</span></legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {ALL_MUSCLES.map((m) => {
              const i = muscles.indexOf(m);
              return (
                <button key={m} type="button" aria-pressed={i >= 0}
                  onClick={() => setMuscles((cur) => (i >= 0 ? cur.filter((x) => x !== m) : [...cur, m].slice(0, 4)))}
                  className={`h-10 rounded-full px-3.5 text-sm font-semibold ${i === 0 ? "bg-[var(--accent)] text-[#0e0f12]" : i > 0 ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border border-[var(--border)] bg-[var(--input-bg)] text-[var(--text-70)]"}`}>
                  {m}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>
      <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border)] px-4 pt-3" style={{ paddingBottom: "max(20px, env(safe-area-inset-bottom))" }}>
        {error && <p className="col-span-2 text-sm text-[var(--warn)]" role="alert">{error}</p>}
        <button onClick={onCancel} className="h-12 rounded-2xl bg-[var(--input-bg)] font-semibold">Back</button>
        <button onClick={save} disabled={saving || name.trim().length < 2} className="h-12 rounded-2xl bg-[var(--accent)] font-bold text-[#0e0f12] disabled:opacity-50">
          {saving ? "Saving…" : "Create & add"}
        </button>
      </div>
    </div>
  );
}
