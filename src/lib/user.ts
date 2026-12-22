import { redirect } from "next/navigation";
import { auth } from "@/auth";

/**
 * The signed-in person's email, or off to the sign-in page.
 * Call this first in every page and server action: proxy.ts only checks that a
 * sign-in cookie exists, this checks that it is real. `from` is the page to return to.
 */
export async function requireUser(from?: string): Promise<string> {
  const email = (await auth())?.user?.email;
  if (!email) redirect(from ? `/sign-in?next=${encodeURIComponent(from)}` : "/sign-in");
  return email;
}
