"use client";

import { useState } from "react";

const END = "Look at my recent workouts, notes and routines in Fitness Log first, then send it to my app with suggest_workout.";
const ASKS = [
  { label: "Something fresh", hint: "Swap in old favourites", text: `Make me a fresh version of one of my routines, with exercises I used to do a lot but haven't done lately. ${END}` },
  { label: "Fill the gap", hint: "What you train least", text: `Make me a short workout for the muscles I train least. ${END}` },
  { label: "30 minutes", hint: "Your next workout, shorter", text: `I only have 30 minutes. Make me a shorter version of the workout that is next for me. ${END}` },
  { label: "On the road", hint: "Hotel or another gym", text: `I'm travelling. Make me a workout I can do with bodyweight and, if there are any, dumbbells. ${END}` },
];

/** Opens Claude with the question already typed. The question is copied too, in case Claude opens empty. */
export function AskClaude() {
  const [asked, setAsked] = useState(false);
  return (
    <section className="rounded-3xl border border-[var(--good-line)] bg-[var(--card)] p-4" aria-labelledby="ask-h">
      <h2 id="ask-h" className="text-[17px] font-bold">New workout from Claude</h2>
      <p className="text-sm text-[var(--muted)]">What do you need?</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {ASKS.map((a) => (
          <a
            key={a.label}
            href={`https://claude.ai/new?q=${encodeURIComponent(a.text)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              navigator.clipboard?.writeText(a.text).catch(() => {});
              setAsked(true);
            }}
            className="rounded-2xl bg-[var(--input-bg)] px-3.5 py-3 hover:bg-[var(--input-hover)]"
          >
            <span className="block text-[15px] font-semibold leading-tight">{a.label}</span>
            <span className="mt-0.5 block text-[13px] leading-tight text-[var(--muted)]">{a.hint}</span>
          </a>
        ))}
      </div>
      <p role="status" className="mt-3 text-[13px] leading-snug text-[var(--muted)]">
        {asked ? "Send the question in Claude. If it opened empty, paste it: it’s already copied. Then come back here for your workout." : "Opens Claude with your question ready to send."}
      </p>
    </section>
  );
}
