import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { callbackUrl, createCode, disconnect, isAllowedEmail, isConnected, maySuggest, parseAuthorize, resourceOf, setSuggest } from "@/lib/connector";

export const dynamic = "force-dynamic";

const PRIMARY = "min-h-12 w-full rounded-2xl bg-[var(--accent)] px-4 font-semibold text-white";
const SECONDARY = "min-h-12 w-full rounded-2xl border border-[var(--border)] px-4 font-semibold text-[var(--text)]";

async function origin() {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
}

export default async function ConnectClaudePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const base = await origin();
  const connecting = params.client_id !== undefined;
  const request = connecting ? parseAuthorize(params, base) : null;
  const email = (await auth())?.user?.email;

  if (request && "error" in request) {
    return <Card title="Can’t connect"><p className="text-[var(--muted)]">{request.error} Nothing was shared.</p></Card>;
  }

  if (!isAllowedEmail(email)) {
    const query = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
    return (
      <Card title="Connect to Claude">
        <p className="text-[var(--muted)]">Sign in first, so we know it’s you.</p>
        <form action={async () => {
          "use server";
          await signIn("google", { redirectTo: query ? `/connect/claude?${query}` : "/connect/claude" });
        }}>
          <button className={PRIMARY}>Continue with Google</button>
        </form>
      </Card>
    );
  }

  if (request) {
    return (
      <Card title="Let Claude read your fitness log?">
        <ul className="list-disc space-y-1 pl-5 text-[var(--text-70)]">
          <li>Claude can see your workouts, exercises, routines and weigh-ins.</li>
          <li>Claude can’t change or delete anything. You can let it suggest workout changes, but that stays off until you switch it on.</li>
          <li>You can disconnect at any time on this page.</li>
        </ul>
        <p className="text-sm text-[var(--muted)]">Signed in as {email}. Only continue if you just started this from Claude.</p>
        <form className="space-y-3" action={async (form: FormData) => {
          "use server";
          // Check everything again: this runs as its own request
          const user = (await auth())?.user?.email;
          const r = parseAuthorize(params, await origin());
          if (!isAllowedEmail(user) || "error" in r) redirect("/connect/claude");
          if (form.get("choice") !== "allow") redirect(callbackUrl({ error: "access_denied", state: r.state }));
          redirect(callbackUrl({ code: await createCode(user, r), state: r.state }));
        }}>
          <button name="choice" value="allow" className={PRIMARY}>Allow</button>
          <button name="choice" value="deny" className={SECONDARY}>Cancel</button>
        </form>
      </Card>
    );
  }

  const [connected, suggesting] = await Promise.all([isConnected(email), maySuggest(email)]);
  return (
    <Card title="Claude connector">
      <Link href="/" className="-mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--accent-text)]">← Back</Link>
      <p className="text-[var(--muted)]">{connected ? "Claude is connected and can read your fitness log." : "Claude is not connected."}</p>
      {connected && (
        <form className="space-y-3 rounded-2xl bg-[var(--input-bg)] p-4" action={async () => {
          "use server";
          const user = (await auth())?.user?.email;
          if (isAllowedEmail(user)) await setSuggest(user, !(await maySuggest(user)));
          redirect("/connect/claude");
        }}>
          <p className="font-semibold">Workout suggestions: {suggesting ? "on" : "off"}</p>
          <p className="text-sm text-[var(--text-70)]">Claude can suggest weights and reps for your next workout, and complete new workouts. Nothing changes until you accept it in this app.</p>
          <button className={suggesting ? SECONDARY : PRIMARY}>{suggesting ? "Switch off" : "Switch on"}</button>
        </form>
      )}
      {connected ? (
        <form action={async () => {
          "use server";
          const user = (await auth())?.user?.email;
          if (isAllowedEmail(user)) await disconnect(user);
          redirect("/connect/claude");
        }}>
          <button className={SECONDARY}>Disconnect Claude</button>
        </form>
      ) : (
        <div className="space-y-2 text-sm text-[var(--muted)]">
          <p>In Claude, open Settings → Connectors, add a custom connector named “Fitness Log” and paste this address:</p>
          <code className="block select-all break-all rounded-xl bg-[var(--input-bg)] p-3 text-[var(--text)]">{resourceOf(base)}</code>
        </div>
      )}
    </Card>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-5">
      <div className="w-full max-w-sm space-y-5 rounded-[28px] border border-[var(--border)] bg-[var(--card)] p-6">
        <h1 className="display text-2xl font-bold">{title}</h1>
        {children}
      </div>
    </main>
  );
}
