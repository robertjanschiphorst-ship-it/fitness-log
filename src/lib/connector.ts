import { createHash, randomBytes, randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";

/**
 * Sign-in for the Claude connector (OAuth 2.1 with PKCE), locked to Claude:
 * approvals can only ever be sent to Claude's own callback address.
 */
export const SCOPE = "workouts:read";
export const CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback";
export const REGISTERED_CLIENT_ID = "claude-connector";

const MINUTE = 60_000;
const CODE_TTL = 2 * MINUTE;
export const ACCESS_TTL = 60 * MINUTE;
const REFRESH_TTL = 90 * 24 * 60 * MINUTE;
/** A refresh key used twice within this window is a network retry, not theft. */
const REFRESH_GRACE = MINUTE;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function originOf(req: Request): string {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}
export const resourceOf = (origin: string) => `${origin}/api/mcp`;

export function isAllowedEmail(email: string | null | undefined): email is string {
  if (!email) return false;
  return (process.env.ALLOWED_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean).includes(email);
}

/** Either the id we hand out on registration, or a client document hosted by Claude itself. */
export function isClaudeClient(clientId: string): boolean {
  if (clientId === REGISTERED_CLIENT_ID) return true;
  try {
    const u = new URL(clientId);
    return u.protocol === "https:" && !u.port && !u.username && ["claude.ai", "claude.com"].includes(u.hostname);
  } catch {
    return false;
  }
}

export type AuthorizeRequest = { clientId: string; codeChallenge: string; state: string | null; resource: string };

/** Checks everything Claude sent along. Returns a message when the request must be refused. */
export function parseAuthorize(p: Record<string, string | string[] | undefined>, origin: string): AuthorizeRequest | { error: string } {
  const get = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : null);
  const clientId = get("client_id");
  const codeChallenge = get("code_challenge");
  if (!clientId || !isClaudeClient(clientId)) return { error: "This request didn’t come from Claude." };
  if (get("redirect_uri") !== CLAUDE_CALLBACK) return { error: "This request would send access somewhere other than Claude." };
  if (get("response_type") !== "code") return { error: "Unsupported request type." };
  if (get("code_challenge_method") !== "S256" || !codeChallenge || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return { error: "The request is missing its security check." };
  }
  const resource = resourceOf(origin);
  const asked = get("resource");
  if (asked && asked.replace(/\/$/, "") !== resource) return { error: "The request is for a different app address." };
  return { clientId, codeChallenge, state: get("state"), resource };
}

export function callbackUrl(params: Record<string, string | null>): string {
  const u = new URL(CLAUDE_CALLBACK);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  return u.toString();
}

type Grant = { grantId: string; userId: string; clientId: string; resource: string };

async function issue(kind: "code" | "access" | "refresh" | "weight" | "suggest", grant: Grant, ttl: number, codeChallenge?: string) {
  const token = randomBytes(32).toString("base64url");
  await prisma.connectorToken.create({
    data: {
      kind, hash: sha256(token), codeChallenge, expiresAt: new Date(Date.now() + ttl),
      grantId: grant.grantId, userId: grant.userId, clientId: grant.clientId, resource: grant.resource,
    },
  });
  return token;
}

export async function createCode(userId: string, r: AuthorizeRequest) {
  await prisma.connectorToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return issue("code", { grantId: randomUUID(), userId, clientId: r.clientId, resource: r.resource }, CODE_TTL, r.codeChallenge);
}

async function issuePair(grant: Grant) {
  const access_token = await issue("access", grant, ACCESS_TTL);
  const refresh_token = await issue("refresh", grant, REFRESH_TTL);
  return { access_token, token_type: "Bearer", expires_in: ACCESS_TTL / 1000, refresh_token, scope: SCOPE };
}

/** Marks a key as used. False if somebody else already did. */
async function consume(id: string) {
  const { count } = await prisma.connectorToken.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } });
  return count === 1;
}
const revoke = (grantId: string) => prisma.connectorToken.deleteMany({ where: { grantId } });

export async function exchangeCode(code: string, verifier: string, clientId: string, redirectUri: string | null, resource: string) {
  const row = await prisma.connectorToken.findUnique({ where: { hash: sha256(code) } });
  if (!row || row.kind !== "code") return null;
  if (row.usedAt) {
    await revoke(row.grantId); // a code used twice may be stolen: end the whole connection
    return null;
  }
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const ok = row.expiresAt > new Date() && row.clientId === clientId && row.resource === resource
    && redirectUri === CLAUDE_CALLBACK && row.codeChallenge === challenge && isAllowedEmail(row.userId);
  if (!(await consume(row.id)) || !ok) return null;
  return issuePair(row);
}

export async function refresh(token: string, clientId: string, resource: string) {
  const row = await prisma.connectorToken.findUnique({ where: { hash: sha256(token) } });
  if (!row || row.kind !== "refresh" || row.clientId !== clientId || row.resource !== resource) return null;
  if (row.expiresAt <= new Date() || !isAllowedEmail(row.userId)) return null;
  if (row.usedAt && Date.now() - row.usedAt.getTime() > REFRESH_GRACE) {
    await revoke(row.grantId);
    return null;
  }
  if (!row.usedAt) await consume(row.id);
  return issuePair(row);
}

/** The signed-in owner behind a request from Claude, or null. */
export const userFromBearer = (req: Request) => userFromKey(req, "access", resourceOf(originOf(req)));

async function userFromKey(req: Request, kind: "access" | "weight", resource: string): Promise<string | null> {
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.headers.get("authorization") ?? "");
  if (!m) return null;
  const row = await prisma.connectorToken.findUnique({ where: { hash: sha256(m[1]) } });
  if (!row || row.kind !== kind || row.expiresAt <= new Date()) return null;
  if (row.resource !== resource || !isAllowedEmail(row.userId)) return null;
  return row.userId;
}

export const isConnected = async (userId: string) =>
  (await prisma.connectorToken.count({ where: { userId, kind: "refresh", usedAt: null, expiresAt: { gt: new Date() } } })) > 0;
export const disconnect = (userId: string) =>
  prisma.connectorToken.deleteMany({ where: { userId, kind: { in: ["code", "access", "refresh", "suggest"] } } });

/** Whether Claude may send workout suggestions. Off until the user switches it on in the app. */
export const maySuggest = async (userId: string) =>
  (await prisma.connectorToken.count({ where: { userId, kind: "suggest", expiresAt: { gt: new Date() } } })) > 0;
export async function setSuggest(userId: string, on: boolean) {
  await prisma.connectorToken.deleteMany({ where: { userId, kind: "suggest" } });
  if (on) await issue("suggest", { grantId: randomUUID(), userId, clientId: "permission", resource: "" }, 5 * 365 * 24 * 60 * MINUTE);
}

/** The iPhone shortcut's key: separate from Claude's, and only good for adding weigh-ins. One at a time. */
const WEIGHT_KEY_TTL = 5 * 365 * 24 * 60 * MINUTE;
const weightAddress = (origin: string) => `${origin}/api/weight`;

export const removeWeightKey = (userId: string) => prisma.connectorToken.deleteMany({ where: { userId, kind: "weight" } });
export const hasWeightKey = async (userId: string) =>
  (await prisma.connectorToken.count({ where: { userId, kind: "weight", expiresAt: { gt: new Date() } } })) > 0;
export async function createWeightKey(userId: string, origin: string) {
  await removeWeightKey(userId);
  return issue("weight", { grantId: randomUUID(), userId, clientId: "iphone", resource: weightAddress(origin) }, WEIGHT_KEY_TTL);
}
export const userFromWeightKey = (req: Request) => userFromKey(req, "weight", weightAddress(originOf(req)));
