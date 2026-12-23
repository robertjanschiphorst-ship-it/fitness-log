import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { maySuggest, originOf, SCOPE, userFromBearer } from "@/lib/connector";
import { createServer } from "@/lib/connector-tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function unauthorized(req: Request) {
  const meta = `${originOf(req)}/.well-known/oauth-protected-resource/api/mcp`;
  const invalid = req.headers.has("authorization") ? `error="invalid_token", ` : "";
  return Response.json({ error: "unauthorized" }, {
    status: 401,
    headers: { "WWW-Authenticate": `Bearer ${invalid}resource_metadata="${meta}", scope="${SCOPE}"`, "Cache-Control": "no-store" },
  });
}

/** The address Claude talks to. Nothing is read before the key is verified. */
export async function POST(req: Request) {
  const userId = await userFromBearer(req);
  if (!userId) return unauthorized(req);

  const server = createServer(userId, await maySuggest(userId));
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } finally {
    await server.close();
  }
}

/** No live stream or sessions: every request stands alone. */
async function notAllowed(req: Request) {
  if (!(await userFromBearer(req))) return unauthorized(req);
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
export { notAllowed as GET, notAllowed as DELETE };
