import { NextResponse, type NextRequest } from "next/server";
import { authConfig, safeNext, SESSION_COOKIE, verifySessionToken } from "@/lib/session";

/**
 * Optional site-wide login for sharing the app beyond your own machine.
 * Enabled when SITE_PASSWORD is set; the username is SITE_USER (default "team").
 * Visitors without a valid session cookie are sent to /login; the /api proxy answers 401,
 * so the backend is protected too.
 */
export const config = { matcher: "/((?!_next/static|_next/image|favicon.ico).*)" };

// The landing page is public (it shows no data) so visitors can find the Log in button.
const PUBLIC_PATHS = ["/", "/login", "/auth/login", "/auth/logout"];

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const auth = authConfig();

  if (!auth.enabled) {
    return pathname === "/login" ? NextResponse.redirect(new URL("/dashboard", req.url)) : NextResponse.next();
  }

  const signedIn = await verifySessionToken(auth.secret, req.cookies.get(SESSION_COOKIE)?.value);

  if (PUBLIC_PATHS.includes(pathname)) {
    // Already signed in → skip the login form.
    if (pathname === "/login" && signedIn) {
      return NextResponse.redirect(new URL(safeNext(req.nextUrl.searchParams.get("next")), req.url));
    }
    return NextResponse.next();
  }

  if (signedIn) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ detail: "Sign in required." }, { status: 401 });
  }
  const login = new URL("/login", req.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}
