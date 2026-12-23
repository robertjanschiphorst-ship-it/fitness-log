"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  {
    href: "/",
    label: "Today",
    match: (p: string) => p === "/",
    icon: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  },
  {
    href: "/templates",
    label: "Train",
    match: (p: string) => p.startsWith("/templates") || p.startsWith("/ideas") || p.startsWith("/programs"),
    icon: <path d="M6 6v12M18 6v12M3 9v6M21 9v6M6 12h12" />,
  },
  {
    href: "/progress",
    label: "Progress",
    match: (p: string) => p.startsWith("/progress"),
    icon: (
      <>
        <path d="M3 17l6-6 4 4 8-8" />
        <path d="M15 7h6v6" />
      </>
    ),
  },
  {
    href: "/history",
    label: "History",
    match: (p: string) => p.startsWith("/history"),
    icon: (
      <>
        <rect x="4" y="5" width="16" height="16" rx="2" />
        <path d="M4 10h16M9 3v4M15 3v4" />
      </>
    ),
  },
];

/** Phone-style tab bar. Hidden on sign-in and while logging a workout (that screen has its own controls). */
export function BottomNav() {
  const pathname = usePathname() ?? "/";
  if (pathname === "/sign-in" || pathname.startsWith("/connect") || pathname.startsWith("/sessions/")) return null;

  return (
    <>
      {/* Spacer so page content never hides behind the bar */}
      <div aria-hidden="true" style={{ height: "calc(76px + env(safe-area-inset-bottom))" }} />
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur"
        style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto grid max-w-3xl grid-cols-4 px-2 pt-2">
          {TABS.map((t) => {
            const active = t.match(pathname);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition-colors ${
                  active ? "text-[var(--accent-text)]" : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  {t.icon}
                </svg>
                {t.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
