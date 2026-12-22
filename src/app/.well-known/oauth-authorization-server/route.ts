import { originOf, SCOPE } from "@/lib/connector";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const origin = originOf(req);
  return Response.json({
    issuer: origin,
    authorization_endpoint: `${origin}/connect/claude`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    scopes_supported: [SCOPE],
  });
}
