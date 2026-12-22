import { originOf, resourceOf, SCOPE } from "@/lib/connector";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const origin = originOf(req);
  return Response.json({
    resource: resourceOf(origin),
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Fitness Log",
  });
}
