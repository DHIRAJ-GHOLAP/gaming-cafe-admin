import { NextResponse, type NextRequest } from "next/server";
import { hasSupabaseEnv } from "@/lib/supabase/client";
import { updateSession } from "@/lib/supabase/middleware";
import { DEMO_ROLE_COOKIE } from "@/lib/constants";

export async function middleware(request: NextRequest) {
  // No Supabase credentials configured yet: run the local demo store so the
  // Phase 1 UI is reviewable. Demo mode is explicitly surfaced in the UI.
  if (!hasSupabaseEnv()) {
    const path = request.nextUrl.pathname;
    const role = request.cookies.get(DEMO_ROLE_COOKIE)?.value;
    const onLogin = path.startsWith("/login");

    if (!role && !onLogin) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
    if (role && onLogin) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
