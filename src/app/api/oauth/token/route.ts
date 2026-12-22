import { exchangeCode, originOf, refresh, resourceOf } from "@/lib/connector";

const headers = { "Cache-Control": "no-store", Pragma: "no-cache" };
const fail = (error: string) => Response.json({ error }, { status: 400, headers });

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const get = (k: string) => { const v = form?.get(k); return typeof v === "string" && v ? v : null; };
  const resource = resourceOf(originOf(req));
  const asked = get("resource");
  if (asked && asked.replace(/\/$/, "") !== resource) return fail("invalid_target");
  const clientId = get("client_id");
  if (!clientId) return fail("invalid_request");

  const grantType = get("grant_type");
  if (grantType === "authorization_code") {
    const code = get("code"), verifier = get("code_verifier");
    if (!code || !verifier) return fail("invalid_request");
    const tokens = await exchangeCode(code, verifier, clientId, get("redirect_uri"), resource);
    return tokens ? Response.json(tokens, { headers }) : fail("invalid_grant");
  }
  if (grantType === "refresh_token") {
    const token = get("refresh_token");
    if (!token) return fail("invalid_request");
    const tokens = await refresh(token, clientId, resource);
    return tokens ? Response.json(tokens, { headers }) : fail("invalid_grant");
  }
  return fail("unsupported_grant_type");
}
