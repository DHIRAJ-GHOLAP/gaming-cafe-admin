import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Profile } from '@/types/database';

const EXPORT_TABLES = [
  'profiles',
  'cafe_settings',
  'stations',
  'games_catalog',
  'menu_items',
  'customers',
  'sessions',
  'session_food_orders',
  'session_controller_events',
  'session_game_events',
  'bookings',
  'expenses',
  'balance_sheet_items',
  'announcements',
  'audit_logs',
  'feedback',
  'cash_counts',
  'whatsapp_credentials',
];

async function isAuthorized(request: Request): Promise<boolean> {
  const token = request.headers.get('x-backup-token') || new URL(request.url).searchParams.get('token');
  const expected = process.env.BACKUP_CRON_TOKEN;
  if (expected && token && token === expected) return true;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single<Profile>();
  return Boolean(profile && profile.is_active && profile.role === 'owner');
}

export async function POST(request: Request) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const admin = createAdminClient();
    const exportData: Record<string, unknown> = {
      exported_at: new Date().toISOString(),
    };

    for (const table of EXPORT_TABLES) {
      const { data, error } = await admin.from(table).select('*');
      if (error) {
        // Some tables may not exist yet; skip them.
        exportData[table] = { error: error.message };
      } else {
        exportData[table] = data ?? [];
      }
    }

    // Ensure the bucket exists.
    try {
      await admin.storage.createBucket('backups', { public: false });
    } catch {
      // Bucket may already exist; ignore.
    }

    const filename = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    const body = JSON.stringify(exportData, null, 2);
    const { error: uploadError } = await admin.storage
      .from('backups')
      .upload(filename, body, { contentType: 'application/json', upsert: false });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 400 });
    }

    const { data: signed } = await admin.storage
      .from('backups')
      .createSignedUrl(filename, 60 * 60 * 24 * 7);

    return NextResponse.json({
      ok: true,
      filename,
      signed_url: signed?.signedUrl ?? null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Backup failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  // Convenience for cron services that only support GET.
  return POST(request);
}