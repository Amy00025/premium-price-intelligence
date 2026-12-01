import { NextResponse, type NextRequest } from "next/server";
import { authConfig, createSessionToken, safeEqual, safeNext, SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = authConfig();
  let body: { username?: unknown; password?: unknown; next?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    /* empty or malformed body → treated as wrong credentials */
  }
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (auth.enabled && !(safeEqual(username, auth.user) && safeEqual(password, auth.password))) {
    // Slow down guessing.
    await new Promise((r) => setTimeout(r, 800));
    return NextResponse.json({ detail: "Incorrect username or password." }, { status: 401 });
  }

  const res = NextResponse.json({ next: safeNext(body.next) });
  if (auth.enabled) {
    const https = req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:";
    res.cookies.set(SESSION_COOKIE, await createSessionToken(auth.secret), {
      httpOnly: true, sameSite: "lax", secure: https, path: "/", maxAge: SESSION_MAX_AGE,
    });
  }
  return res;
}
