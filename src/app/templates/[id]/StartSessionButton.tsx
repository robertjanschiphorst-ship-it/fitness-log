"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function StartSessionButton({ templateId, label = "Start workout" }: { templateId: string; label?: string }) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleClick() {
    setLoading(true);

    try {
      const res = await fetch("/api/sessions/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ templateId }),
      });

      // Read as text first (prevents crash if not JSON)
      const text = await res.text();
      let data: any = null;

      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }

      if (!res.ok) {
        alert(data?.error ?? `Start session failed (${res.status})`);
        return;
      }

      if (!data?.sessionId) {
        alert("No sessionId returned from server");
        return;
      }

      router.push(`/sessions/${data.sessionId}`);
    } catch (err) {
      console.error(err);
      alert("Network or server error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      disabled={loading}
      onClick={handleClick}
      className="h-12 shrink-0 rounded-2xl bg-[var(--accent)] px-5 text-[15px] font-bold text-[#0e0f12] disabled:opacity-60 active:scale-95"
    >
      {loading ? "Starting…" : label}
    </button>
  );
}