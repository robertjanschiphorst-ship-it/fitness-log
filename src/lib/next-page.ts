/** Where to go after signing in. Only plain pages of this app; anything else goes home. */
export function nextPage(next: unknown): string {
  return typeof next === "string" && next.length < 200 && /^(\/[\w-]+)+$/.test(next) && !/^\/(api|sign-in)(\/|$)/.test(next) ? next : "/";
}
