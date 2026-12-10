import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/rate-limit';
import type { Profile } from '@/types/database';

const happyHourSchema = z.object({
  happy_hour_enabled: z.boolean(),
  happy_hour_start: z.string().regex(/^\d{2}:\d{2}$/),
  happy_hour_end: z.string().regex(/^\d{2}:\d{2}$/),
  happy_hour_discount_percent: z.number().min(0).max(100),
});

async function requireAdminLevel() {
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
    !(profile.role === 'owner' || profile.role === 'admin')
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

export async function GET() {
  const auth = await requireAdminLevel();
  if ('error' in auth && auth.error) return auth.error;

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('cafe_settings')
      .select(
        'happy_hour_enabled, happy_hour_start, happy_hour_end, happy_hour_discount_percent'
      )
      .eq('id', 1)
      .maybeSingle();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(data ?? {});
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load happy hour';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip =
    forwarded.split(',')[0].trim() || request.headers.get('cf-connecting-ip') || 'unknown';
  const rl = checkRateLimit(`happy-hour:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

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

  const auth = await requireAdminLevel();
  if ('error' in auth && auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = happyHourSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid happy hour input' },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('cafe_settings')
      .upsert(
        {
          id: 1,
          happy_hour_enabled: parsed.data.happy_hour_enabled,
          happy_hour_start: parsed.data.happy_hour_start,
          happy_hour_end: parsed.data.happy_hour_end,
          happy_hour_discount_percent: parsed.data.happy_hour_discount_percent,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      )
      .select(
        'happy_hour_enabled, happy_hour_start, happy_hour_end, happy_hour_discount_percent'
      )
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await admin.from('audit_logs').insert({
      actor_id: auth.profile?.id ?? null,
      action: 'happy_hour.update',
      entity_table: 'cafe_settings',
      entity_id: '1',
      old_value: null,
      new_value: parsed.data,
    });

    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save happy hour';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}