"use client";

import { useEffect, useRef, useState } from "react";
import { NOTE_MAX } from "@/lib/training";

type Status = "idle" | "saving" | "saved" | "failed";

/** A note about one exercise in this workout. Saves by itself shortly after you stop typing. */
export function NoteBox({
  sessionExerciseId,
  value,
  stored,
  last,
  onChange,
}: {
  sessionExerciseId: string;
  value: string;
  /** What the server had when the page loaded */
  stored: string;
  last: { date: string; note: string } | null;
  onChange: (note: string) => void;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const latest = useRef(value);
  const onServer = useRef(stored);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const save = useRef(async () => {});

  useEffect(() => {
    save.current = async () => {
      clearTimeout(timer.current);
      if (busy.current) return;
      busy.current = true;
      try {
        // Keeps going until the newest text is stored, so an older version never wins
        while (latest.current !== onServer.current) {
          const note = latest.current;
          setStatus("saving");
          const res = await fetch("/api/sessions/note", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionExerciseId, note }),
            keepalive: true,
          });
          if (!res.ok) throw new Error();
          onServer.current = note;
          setStatus("saved");
        }
      } catch {
        setStatus("failed");
      } finally {
        busy.current = false;
      }
    };
    const now = () => void save.current();
    now(); // text that wasn't stored yet when this exercise was closed
    // Leaving the app or closing the exercise saves straight away
    document.addEventListener("visibilitychange", now);
    return () => {
      document.removeEventListener("visibilitychange", now);
      now();
    };
  }, [sessionExerciseId]);

  return (
    <div className="rounded-3xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={`note-${sessionExerciseId}`} className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Notes
        </label>
        <span role="status" className="text-[13px] text-[var(--muted)]">
          {status === "saving" ? "Saving…" : status === "saved" ? "Saved ✓" : ""}
        </span>
      </div>
      <textarea
        id={`note-${sessionExerciseId}`}
        rows={2}
        maxLength={NOTE_MAX}
        value={value}
        placeholder="How did it feel? For example: lower back felt tight"
        onChange={(e) => {
          latest.current = e.target.value;
          onChange(e.target.value);
          setStatus("idle");
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void save.current(), 800);
        }}
        onBlur={() => void save.current()}
        className="mt-1.5 block w-full resize-none bg-transparent text-base leading-snug text-[var(--text)] outline-none [field-sizing:content] placeholder:text-[var(--text-35)]"
      />
      {status === "failed" && (
        <button type="button" onClick={() => void save.current()} className="mt-2 h-11 w-full rounded-2xl bg-[var(--input-bg)] text-sm font-semibold text-[var(--warn)]">
          Your note isn’t saved yet. Tap to try again
        </button>
      )}
      {last && (
        <p className="mt-2 border-t border-[var(--border)] pt-2 text-[13px] leading-snug text-[var(--muted)]">
          Your note on {new Date(last.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}:{" "}
          <span className="text-[var(--text-70)]">{last.note}</span>
        </p>
      )}
    </div>
  );
}
