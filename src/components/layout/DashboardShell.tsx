'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutGrid,
  Map,
  CalendarClock,
  Users,
  Megaphone,
  Landmark,
  ShieldAlert,
  MessageSquare,
  ChefHat,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { canAccessRoute, ROLE_LABELS } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import type { CafeSettings, Profile } from '@/types/database';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Floor', icon: LayoutGrid },
  { href: '/floor-map', label: 'Floor Map', icon: Map },
  { href: '/bookings', label: 'Bookings', icon: CalendarClock, ownerOnly: true },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/kitchen', label: 'Kitchen', icon: ChefHat },
  { href: '/announcements', label: 'Announcements', icon: Megaphone, ownerOnly: true },
  { href: '/finance', label: 'Finance', icon: Landmark, ownerOnly: true },
  { href: '/audit-logs', label: 'Audit logs', icon: ShieldAlert, ownerOnly: true },
  { href: '/feedback', label: 'Feedback', icon: MessageSquare, ownerOnly: true },
  { href: '/settings', label: 'Settings', icon: Settings, ownerOnly: true },
];

interface DashboardShellProps {
  profile: Profile;
  initialSettings: CafeSettings;
  children: React.ReactNode;
}

export function DashboardShell({
  profile,
  initialSettings,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settings, setSettings] = useState<CafeSettings>(initialSettings);
  const [realtimeStatus, setRealtimeStatus] = useState<
    'SUBSCRIBED' | 'CONNECTING' | 'ERROR'
  >('CONNECTING');
  const [clockText, setClockText] = useState<string>('');

  const isOwnerRole = profile.role === 'owner';
  const isKitchenRole = profile.role === 'kitchen';
  const visibleNavItems = NAV_ITEMS.filter((item) =>
    canAccessRoute(profile, item.href)
  );

  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      );
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('shell-cafe-settings')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cafe_settings' },
        (payload) => {
          if (payload.new && typeof payload.new === 'object') {
            setSettings(payload.new as CafeSettings);
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeStatus('SUBSCRIBED');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('ERROR');
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  const navLinks = (
    <nav className="flex-1 px-2 py-4 space-y-0.5">
      {visibleNavItems.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === '/'
            ? pathname === '/'
            : pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileOpen(false)}
            className={cn(
              'flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] transition-colors border-l-2',
              active
                ? 'border-zinc-300 text-zinc-100'
                : 'border-transparent text-zinc-500 hover:text-zinc-200'
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#0a0a0b] text-zinc-100">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-56 lg:flex-col border-r border-[#1e1e22] shrink-0">
        <div className="h-14 px-5 flex items-center">
          <span className="text-[13px] font-medium truncate text-zinc-200">
            {settings.cafe_name || 'Multiverse'}
          </span>
        </div>

        {navLinks}

        <div className="px-3 py-3 border-t border-[#1e1e22] space-y-2">
          <div className="px-2">
            <p className="text-[12px] text-zinc-300 truncate">{profile.full_name}</p>
            <p className="text-[10px] text-zinc-600">
              {ROLE_LABELS[profile.role] ?? 'Staff'}
              {!isOwnerRole &&
                !isKitchenRole &&
                (profile.can_apply_discount
                  ? ` · ${profile.max_discount_percent}% cap`
                  : ' · no discounts')}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-60 max-w-[85vw] flex flex-col bg-[#0b0b0d] border-r border-[#1e1e22]">
            <div className="h-14 px-4 flex items-center justify-between">
              <span className="text-[13px] font-medium truncate">
                {settings.cafe_name || 'Multiverse'}
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {navLinks}
            <div className="p-3 border-t border-[#1e1e22]">
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center gap-2 px-2 py-1.5 text-[12px] text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-[#1e1e22] px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 bg-[#0a0a0b]/95 backdrop-blur">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="lg:hidden text-zinc-500 hover:text-zinc-200 cursor-pointer"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="lg:hidden text-[13px] truncate">
              {settings.cafe_name || 'Multiverse'}
            </span>
            <span className="hidden sm:flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-zinc-600">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  realtimeStatus === 'SUBSCRIBED'
                    ? 'bg-emerald-400'
                    : realtimeStatus === 'ERROR'
                      ? 'bg-rose-400'
                      : 'bg-amber-400'
                )}
              />
              {realtimeStatus === 'SUBSCRIBED'
                ? 'Live'
                : realtimeStatus === 'ERROR'
                  ? 'Offline'
                  : 'Connecting'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono text-[12px] tabular-nums text-zinc-400">
              {clockText || '--:--:--'}
            </span>
            <span className="lg:hidden text-[10px] uppercase tracking-[0.14em] text-zinc-600">
              {ROLE_LABELS[profile.role] ?? 'Staff'}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
