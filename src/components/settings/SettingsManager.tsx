'use client';

import { useState } from 'react';
import {
  Monitor,
  Gamepad2,
  Coffee,
  Users,
  Sliders,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { StationsTab } from '@/components/settings/StationsTab';
import { GamesTab, MenuTab } from '@/components/settings/CatalogAndMenuTabs';
import {
  CafeDefaultsTab,
  StaffTab,
} from '@/components/settings/StaffAndDefaultsTabs';
import { WhatsAppApiTab } from '@/components/settings/WhatsAppApiTab';
import type {
  CafeSettings,
  GameCatalogItem,
  MenuItem,
  Profile,
  Station,
  WhatsAppCredentials,
} from '@/types/database';

type SettingsTabKey =
  | 'stations'
  | 'games'
  | 'menu'
  | 'staff'
  | 'defaults'
  | 'whatsapp';

interface SettingsManagerProps {
  currentUserId: string;
  initialSettings: CafeSettings;
  initialStations: Station[];
  initialGames: GameCatalogItem[];
  initialMenu: MenuItem[];
  initialProfiles: Profile[];
  initialWhatsAppCredentials: WhatsAppCredentials;
  canEditPricing: boolean;
  canManageHappyHour?: boolean;
  canBackup?: boolean;
  canEditWhatsApp: boolean;
  canResetPasswords: boolean;
  canManageStaff: boolean;
}

const TABS: {
  key: SettingsTabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: 'stations', label: 'Stations & Floor', icon: Monitor },
  { key: 'games', label: 'Games Catalog', icon: Gamepad2 },
  { key: 'menu', label: 'Food & Snacks', icon: Coffee },
  { key: 'staff', label: 'Staff & RBAC', icon: Users },
  { key: 'defaults', label: 'Cafe & WhatsApp', icon: Sliders },
  { key: 'whatsapp', label: 'WhatsApp API', icon: MessageCircle },
];

export function SettingsManager({
  currentUserId,
  initialSettings,
  initialStations,
  initialGames,
  initialMenu,
  initialProfiles,
  initialWhatsAppCredentials,
  canEditPricing,
  canManageHappyHour,
  canBackup,
  canEditWhatsApp,
  canResetPasswords,
  canManageStaff,
}: SettingsManagerProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('stations');
  const [settings, setSettings] = useState<CafeSettings>(initialSettings);
  const [stations, setStations] = useState<Station[]>(initialStations);
  const [games, setGames] = useState<GameCatalogItem[]>(initialGames);
  const [menu, setMenu] = useState<MenuItem[]>(initialMenu);
  const [profiles, setProfiles] = useState<Profile[]>(initialProfiles);
  const [whatsAppCredentials, setWhatsAppCredentials] =
    useState<WhatsAppCredentials>(initialWhatsAppCredentials);
  const [notice, setNotice] = useState<{ msg: string; isError: boolean } | null>(
    null
  );

  function showNotice(msg: string, isError = false) {
    setNotice({ msg, isError });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Cafe Configuration &amp; Settings
          </h1>
          <p className="text-sm text-zinc-400">
            Controls for floor stations, rates, games, snacks, staff roles and
            WhatsApp defaults. Rates and WhatsApp keys are owner-only.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            const res = await fetch('/api/export');
            if (!res.ok) {
              showNotice('Export failed. Owner access is required.', true);
              return;
            }
            const data = await res.json().catch(() => null);
            if (!data) {
              showNotice('Export failed. The server sent no data.', true);
              return;
            }
            const blob = new Blob([JSON.stringify(data, null, 2)], {
              type: 'application/json',
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `cafe-export-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
          }}
          className="rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900 cursor-pointer"
        >
          Export all data (JSON)
        </button>
      </div>

      {notice && (
        <div
          className={cn(
            'rounded-lg border px-4 py-3 text-sm flex items-center justify-between gap-3',
            notice.isError
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          )}
        >
          <span className="flex items-center gap-2">
            {notice.isError ? (
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            )}
            {notice.msg}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs underline opacity-80 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-zinc-800 pb-3">
        {TABS.filter((tab) => tab.key !== 'whatsapp' || canEditWhatsApp).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer',
                active
                  ? 'bg-emerald-500 text-zinc-950 font-semibold'
                  : 'bg-[#111114] border border-zinc-800 text-zinc-300 hover:bg-zinc-900'
              )}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'stations' && (
        <StationsTab
          stations={stations}
          currencySymbol={settings.currency_symbol}
          canEditPricing={canEditPricing}
          onChange={setStations}
          onNotice={showNotice}
        />
      )}

      {activeTab === 'games' && (
        <GamesTab
          games={games}
          currencySymbol={settings.currency_symbol}
          canEditPricing={canEditPricing}
          onChange={setGames}
          onNotice={showNotice}
        />
      )}

      {activeTab === 'menu' && (
        <MenuTab
          items={menu}
          currencySymbol={settings.currency_symbol}
          onChange={setMenu}
          onNotice={showNotice}
        />
      )}

      {activeTab === 'staff' && (
        <StaffTab
          profiles={profiles}
          currentUserId={currentUserId}
          onChange={setProfiles}
          onNotice={showNotice}
          canResetPasswords={canResetPasswords}
          canManageStaff={canManageStaff}
        />
      )}

      {activeTab === 'defaults' && (
        <CafeDefaultsTab
          settings={settings}
          onChange={setSettings}
          onNotice={showNotice}
          canEditPricing={canEditPricing}
          canManageHappyHour={canManageHappyHour}
          canBackup={canBackup}
        />
      )}

      {activeTab === 'whatsapp' && (
        <WhatsAppApiTab
          credentials={whatsAppCredentials}
          onChange={setWhatsAppCredentials}
          onNotice={showNotice}
        />
      )}
    </div>
  );
}
