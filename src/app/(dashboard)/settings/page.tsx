import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import {
  canAccessSettings,
  canManagePricing,
  canManageWhatsApp,
  canResetStaffPassword,
  homeRouteFor,
  isAdminLevel,
  isOwner,
} from '@/lib/permissions';
import { SettingsManager } from '@/components/settings/SettingsManager';
import type {
  CafeSettings,
  GameCatalogItem,
  MenuItem,
  Profile,
  Station,
  WhatsAppCredentials,
} from '@/types/database';

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single<Profile>();

  if (!canAccessSettings(profile)) {
    redirect(homeRouteFor(profile));
  }

  const [
    { data: settings },
    { data: stations },
    { data: games },
    { data: menu },
    { data: profiles },
    { data: whatsAppCredentials },
  ] = await Promise.all([
    supabase.from('cafe_settings').select('*').eq('id', 1).single<CafeSettings>(),
    supabase
      .from('stations')
      .select('*')
      .order('grid_order', { ascending: true })
      .order('slot_number', { ascending: true })
      .returns<Station[]>(),
    supabase
      .from('games_catalog')
      .select('*')
      .order('title', { ascending: true })
      .returns<GameCatalogItem[]>(),
    supabase
      .from('menu_items')
      .select('*')
      .order('category', { ascending: true })
      .order('name', { ascending: true })
      .returns<MenuItem[]>(),
    supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: true })
      .returns<Profile[]>(),
    supabase
      .from('whatsapp_credentials')
      .select('*')
      .eq('id', 1)
      .maybeSingle<WhatsAppCredentials>(),
  ]);

  const safeSettings: CafeSettings = settings ?? {
    id: 1,
    cafe_name: 'Multiverse',
    maps_url: '',
    default_booking_reminder: 'Please bring your own headphones and arrive 5 mins early.',
    currency_symbol: '₹',
    opening_cash_balance: 0,
    opening_bank_balance: 0,
    whatsapp_cloud_enabled: false,
    gst_number: null,
    gst_rate: 0,
    happy_hour_enabled: false,
    happy_hour_start: '14:00',
    happy_hour_end: '17:00',
    happy_hour_discount_percent: 50,
    updated_at: new Date(0).toISOString(),
  };

  const safeWhatsAppCredentials: WhatsAppCredentials = whatsAppCredentials ?? {
    id: 1,
    phone_number_id: null,
    access_token: null,
    business_account_id: null,
    verify_token: null,
    updated_at: new Date(0).toISOString(),
  };

  return (
    <SettingsManager
      currentUserId={user.id}
      initialSettings={safeSettings}
      initialStations={stations ?? []}
      initialGames={games ?? []}
      initialMenu={menu ?? []}
      initialProfiles={profiles ?? []}
      initialWhatsAppCredentials={safeWhatsAppCredentials}
      canEditPricing={canManagePricing(profile)}
      canManageHappyHour={isAdminLevel(profile)}
      canBackup={isOwner(profile)}
      canEditWhatsApp={canManageWhatsApp(profile)}
      canResetPasswords={canResetStaffPassword(profile)}
      canManageStaff={isOwner(profile)}
    />
  );
}
