"use client";

import { useActionState } from "react";

/** Shows a fresh key once; it can't be looked up again. */
export function NewKey({ action, label }: { action: () => Promise<string>; label: string }) {
  const [key, run, busy] = useActionState(action, "");
  if (key) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-[var(--text-70)]">Your key. Copy it now: it’s shown only once. Paste it when the shortcut asks for it, and nowhere else.</p>
        <code className="block select-all break-all rounded-xl bg-[var(--input-bg)] p-3 text-[var(--text)]">{key}</code>
        <button type="button" onClick={() => navigator.clipboard.writeText(key)} className="min-h-12 w-full rounded-2xl border border-[var(--border)] px-4 font-semibold text-[var(--text)]">Copy key</button>
      </div>
    );
  }
  return (
    <form action={run}>
      <button disabled={busy} className="min-h-12 w-full rounded-2xl bg-[var(--accent)] px-4 font-semibold text-white disabled:opacity-60">{label}</button>
    </form>
  );
}
