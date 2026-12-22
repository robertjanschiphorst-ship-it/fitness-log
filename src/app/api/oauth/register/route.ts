import { CLAUDE_CALLBACK, REGISTERED_CLIENT_ID } from "@/lib/connector";

/** Claude introduces itself here. Nothing is stored: only Claude's callback is ever accepted. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const uris = body?.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.some((u) => u !== CLAUDE_CALLBACK)) {
    return Response.json({ error: "invalid_redirect_uri", error_description: "Only Claude can connect to this app." }, { status: 400 });
  }
  return Response.json({
    client_id: REGISTERED_CLIENT_ID,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: "Claude",
    redirect_uris: [CLAUDE_CALLBACK],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  }, { status: 201 });
}
