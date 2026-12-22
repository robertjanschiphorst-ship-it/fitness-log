/** Reads what the iPhone shortcut sends: one Apple Health reading per line, "2026-12-22T08:10:00+01:00 82.4". */
const MAX_READINGS = 5000;

const lines = (v: unknown): string[] =>
  (Array.isArray(v) ? v.map(String) : typeof v === "string" || typeof v === "number" ? String(v).split(/\r?\n/) : [])
    .map((s) => s.trim()).filter(Boolean);

/** "82.4", "82,4", "82.4 kg" → 82.4; pounds are converted. */
function toNumber(s: string, kind: "weight" | "fat"): number | null {
  const m = /^(\d{1,3}(?:[.,]\d+)?)\s*(kg|lbs?|%)?$/i.exec(s);
  if (!m) return null;
  let n = Number(m[1].replace(",", "."));
  if (/^lb/i.test(m[2] ?? "")) n *= 0.45359237;
  if (kind === "fat" && n > 0 && n <= 1) n *= 100; // Apple Health keeps percentages as 0–1
  const ok = kind === "weight" ? n >= 30 && n <= 250 : n >= 2 && n <= 70;
  return ok ? Math.round(n * 10) / 10 : null;
}

/** The first valid reading of each day. The day is the one on the phone, not UTC. */
function perDay(readings: unknown, kind: "weight" | "fat", latest: string) {
  const all = lines(readings);
  if (all.length > MAX_READINGS) return { error: "Too many readings at once." };
  const first = new Map<string, { at: string; value: number }>();
  let skipped = 0;
  for (const line of all) {
    const [, at = "", raw = ""] = /^(\S+)\s+(.+)$/.exec(line) ?? [];
    const day = /^(\d{4}-\d{2}-\d{2})(?:T|$)/.exec(at)?.[1];
    const value = toNumber(raw, kind);
    const real = day && new Date(`${day}T00:00:00Z`).toJSON()?.startsWith(day);
    if (!day || !real || day < "2010-01-01" || day > latest || value === null) { skipped++; continue; }
    const seen = first.get(day);
    if (!seen || at < seen.at) first.set(day, { at, value });
  }
  return { first, skipped };
}

export type WeighIn = { date: string; weightKg: number; bodyFatPct: number | null };

export function parseWeighIns(body: unknown, now = new Date()): { entries: WeighIn[]; skipped: number } | { error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const latest = new Date(now.getTime() + 24 * 3600_000).toISOString().slice(0, 10); // time zones ahead of UTC
  const w = perDay(b.weight, "weight", latest);
  if ("error" in w) return { error: w.error! };
  const f = perDay(b.fat, "fat", latest);
  if ("error" in f) return { error: f.error! };
  return {
    entries: [...w.first].map(([date, r]) => ({ date, weightKg: r.value, bodyFatPct: f.first.get(date)?.value ?? null })),
    skipped: w.skipped + f.skipped,
  };
}
