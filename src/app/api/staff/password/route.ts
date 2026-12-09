import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/rate-limit';
import type { Profile } from '@/types/database';

const passwordSchema = z.object({
  profile_id: z.string().min(1),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password is too long'),
});

async function requireOwner() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single<Profile>();

  if (
    !profile ||
    !profile.is_active ||
    !['owner', 'admin'].includes(profile.role)
  ) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: Owner or admin only' },
        { status: 403 }
      ),
    };
  }

  return { user, profile };
}

export async function POST(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip =
    forwarded.split(',')[0].trim() ||
    request.headers.get('cf-connecting-ip') ||
    'unknown';
  const rl = checkRateLimit(`staff-password:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  // Reject cross-site form posts even though the session cookie is SameSite.
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const host = request.headers.get('host');
      if (!host || new URL(origin).host !== host) {
        return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
    }
  }

  const auth = await requireOwner();
  if ('error' in auth && auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = passwordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid password input' },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();
    const { error: updateError } = await admin.auth.admin.updateUserById(
      parsed.data.profile_id,
      { password: parsed.data.password }
    );

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 400 });
    }

    await admin.from('audit_logs').insert({
      actor_id: auth.profile?.id ?? null,
      action: 'staff.password_reset',
      entity_table: 'profiles',
      entity_id: parsed.data.profile_id,
      old_value: null,
      new_value: { password_changed: true },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to change the password';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
