import { NextResponse, type NextRequest } from "next/server";

/**
 * Optional site-wide password (HTTP Basic auth) for sharing the app beyond your own machine.
 * Enabled when SITE_PASSWORD is set; the username is SITE_USER (default "team").
 * Covers every page and the /api proxy, so the backend is protected too.
 */
export const config = { matcher: "/((?!_next/static|_next/image|favicon.ico).*)" };

function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export function middleware(req: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  if (!password) return NextResponse.next();
  const user = process.env.SITE_USER || "team";

  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      const sep = decoded.indexOf(":");
      if (sep >= 0 && safeEqual(decoded.slice(0, sep), user) && safeEqual(decoded.slice(sep + 1), password)) {
        return NextResponse.next();
      }
    } catch {
      /* malformed header → challenge again */
    }
  }
  return new NextResponse("Authentication required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Premium Price Intelligence", charset="UTF-8"' },
  });
}
