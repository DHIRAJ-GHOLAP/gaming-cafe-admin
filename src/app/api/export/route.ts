import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isOwner } from '@/lib/permissions';

export const runtime = 'nodejs';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();
  if (!isOwner(profile)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const tables = [
    'profiles',
    'cafe_settings',
    'stations',
    'games_catalog',
    'menu_items',
    'customers',
    'sessions',
    'session_food_orders',
    'session_game_events',
    'bookings',
    'expenses',
    'balance_sheet_items',
    'announcements',
    'audit_logs',
  ];

  const result: Record<string, unknown> = {};
  for (const t of tables) {
    const { data } = await supabase.from(t).select('*');
    result[t] = data ?? [];
  }

  return NextResponse.json(result);
}
