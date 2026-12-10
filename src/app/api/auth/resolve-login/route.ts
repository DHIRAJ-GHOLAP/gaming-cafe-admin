import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';

const schema = z.object({
  identifier: z.string().trim().min(1),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
    }

    const identifier = parsed.data.identifier.trim();

    // Already an email: use it directly.
    if (identifier.includes('@')) {
      return NextResponse.json({ email: identifier });
    }

    const admin = createAdminClient();
    const username = identifier.toLowerCase();

    // Look up profile by username (case-insensitive).
    const { data: profile, error: profileErr } = await admin
      .from('profiles')
      .select('id')
      .ilike('username', username)
      .maybeSingle<{ id: string }>();

    if (profileErr || !profile) {
      // Fall back to matching full_name (case-insensitive) for legacy rows.
      const { data: byName } = await admin
        .from('profiles')
        .select('id')
        .ilike('full_name', username)
        .maybeSingle<{ id: string }>();

      if (!byName) {
        return NextResponse.json({ error: 'Unknown username' }, { status: 404 });
      }

      const { data: user, error: userErr } = await admin.auth.admin.getUserById(
        byName.id
      );
      if (userErr || !user?.user?.email) {
        return NextResponse.json({ error: 'Could not resolve account' }, { status: 404 });
      }
      return NextResponse.json({ email: user.user.email });
    }

    const { data: user, error: userErr } = await admin.auth.admin.getUserById(
      profile.id
    );
    if (userErr || !user?.user?.email) {
      return NextResponse.json({ error: 'Could not resolve account' }, { status: 404 });
    }
    return NextResponse.json({ email: user.user.email });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to resolve login';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}