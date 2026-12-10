import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/rate-limit';
import type { Profile } from '@/types/database';

const createStaffSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  full_name: z.string().min(2),
  username: z.string().trim().min(2).max(40).optional(),
  role: z
    .enum(['owner', 'admin', 'sub_admin', 'manager', 'staff', 'kitchen'])
    .default('staff'),
  max_discount_percent: z.number().min(0).max(100).default(10),
  can_apply_discount: z.boolean().default(true),
});

async function requireManagerLevel() {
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
    !['owner', 'admin', 'sub_admin'].includes(profile.role)
  ) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: Owner, admin or sub-admin only' },
        { status: 403 }
      ),
    };
  }

  return { user, profile };
}

export async function POST(request: Request) {
  // Basic per-IP rate limit to blunt brute-force / abuse of account creation.
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0].trim() || request.headers.get('cf-connecting-ip') || 'unknown';
  const rl = checkRateLimit(`staff:${ip}`, 10, 60_000);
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

  const auth = await requireManagerLevel();
  if ('error' in auth && auth.error) return auth.error;

  try {
    const body = await request.json();
    const parsed = createStaffSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid staff input' },
        { status: 400 }
      );
    }

    // Only the owner can create another owner.
    if (
      parsed.data.role === 'owner' &&
      (!('profile' in auth) || auth.profile.role !== 'owner')
    ) {
      return NextResponse.json(
        { error: 'Only the owner can create an owner account.' },
        { status: 403 }
      );
    }

    const username =
      (parsed.data.username && parsed.data.username.trim()) ||
      parsed.data.email.split('@')[0].toLowerCase();

    const admin = createAdminClient();
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { full_name: parsed.data.full_name, username },
    });

    if (createErr || !created.user) {
      return NextResponse.json(
        { error: createErr?.message || 'Failed to create auth user' },
        { status: 400 }
      );
    }

    const { data: updatedProfile, error: profileErr } = await admin
      .from('profiles')
      .upsert(
        {
          id: created.user.id,
          full_name: parsed.data.full_name,
          username,
          role: parsed.data.role,
          max_discount_percent: parsed.data.max_discount_percent,
          can_apply_discount: parsed.data.can_apply_discount,
          is_active: true,
        },
        { onConflict: 'id' }
      )
      .select()
      .single<Profile>();

    if (profileErr) {
      return NextResponse.json({ error: profileErr.message }, { status: 400 });
    }

    return NextResponse.json({ profile: updatedProfile }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to create staff account';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
