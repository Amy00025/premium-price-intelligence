/**
 * Signed session cookie for the optional site login (SITE_USER / SITE_PASSWORD).
 * Runs in both the Edge middleware and Node route handlers, so it uses Web Crypto only.
 *
 * Token = "<expiresAtSeconds>.<hex HMAC-SHA256(expiresAt)>", keyed by SESSION_SECRET if set,
 * otherwise by the site credentials — so changing the password signs everyone out.
 */
export const SESSION_COOKIE = "ppi_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export function authConfig() {
  const password = process.env.SITE_PASSWORD || "";
  const user = process.env.SITE_USER || "team";
  return { enabled: password.length > 0, user, password, secret: process.env.SESSION_SECRET || `${user}:${password}` };
}

const enc = new TextEncoder();

async function sign(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function createSessionToken(secret: string): Promise<string> {
  const exp = String(Math.floor(Date.now() / 1000) + SESSION_MAX_AGE);
  return `${exp}.${await sign(secret, exp)}`;
}

export async function verifySessionToken(secret: string, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const exp = token.slice(0, dot);
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return false;
  return safeEqual(token.slice(dot + 1), await sign(secret, exp));
}

/** Only same-site relative paths are allowed as a post-login destination. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/dashboard";
}
