import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { canAccessRoute, homeRouteFor } from '@/lib/permissions';
import type { Profile } from '@/types/database';

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key || url.includes('your-project-ref')) {
    // Allow access to /login when Supabase env vars are not configured yet
    if (!request.nextUrl.pathname.startsWith('/login')) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isLoginRoute = pathname.startsWith('/login');
  const isApiRoute = pathname.startsWith('/api/');
  // Public receipt-history pages and the public cafe homepage are reachable
  // without staff login.
  const isPublicRoute =
    pathname === '/r' ||
    pathname.startsWith('/r/') ||
    pathname === '/cafe' ||
    pathname.startsWith('/cafe/');

  // API routes run their own session + role checks.
  if (isApiRoute) {
    return supabaseResponse;
  }

  if (isPublicRoute) {
    return supabaseResponse;
  }

  if (!user) {
    if (isLoginRoute) {
      return supabaseResponse;
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    return NextResponse.redirect(loginUrl);
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, full_name, role, max_discount_percent, can_apply_discount, is_active, created_at')
    .eq('id', user.id)
    .single<Profile>();

  // Signed in but with no active staff profile: send them to the sign-in screen
  // with a reason. Bouncing them to '/' would loop forever on the root route.
  if (!profile || !profile.is_active) {
    if (isLoginRoute) {
      return supabaseResponse;
    }
    const deniedUrl = request.nextUrl.clone();
    deniedUrl.pathname = '/login';
    deniedUrl.search = '?denied=1';
    return NextResponse.redirect(deniedUrl);
  }

  if (isLoginRoute) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = homeRouteFor(profile);
    return NextResponse.redirect(homeUrl);
  }

  if (!canAccessRoute(profile, pathname)) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = homeRouteFor(profile);
    return NextResponse.redirect(homeUrl);
  }

  return supabaseResponse;
}
