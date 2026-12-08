'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutGrid,
  CalendarClock,
  Users,
  Megaphone,
  Landmark,
  ShieldAlert,
  Settings,
  LogOut,
  Menu,
  X,
  Radio,
  Gamepad2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { CafeSettings, Profile } from '@/types/database';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
  phaseNote?: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Live Floor', icon: LayoutGrid },
  { href: '/bookings', label: 'Pre-Bookings', icon: CalendarClock },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/announcements', label: 'Announcements', icon: Megaphone, ownerOnly: true },
  { href: '/finance', label: 'Mini Finance', icon: Landmark, ownerOnly: true },
  { href: '/audit-logs', label: 'Audit Logs', icon: ShieldAlert, ownerOnly: true },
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
  const [realtimeStatus, setRealtimeStatus] = useState<'SUBSCRIBED' | 'CONNECTING' | 'ERROR'>('CONNECTING');
  const [clockText, setClockText] = useState<string>('');

  const isOwnerRole = profile.role === 'owner';
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.ownerOnly || isOwnerRole);

  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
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
    <nav className="flex-1 px-3 py-4 space-y-1">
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
              'flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
              active
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 border border-transparent'
            )}
          >
            <span className="flex items-center gap-3">
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </span>
            {item.ownerOnly && (
              <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                Owner
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#09090B] text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-zinc-800/90 bg-[#0C0C0E] shrink-0">
        <div className="h-16 px-4 border-b border-zinc-800/90 flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <Gamepad2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight text-zinc-50 truncate">
              {settings.cafe_name || 'Gaming Cafe'}
            </p>
            <p className="text-[11px] uppercase tracking-widest text-zinc-500">
              Command Deck
            </p>
          </div>
        </div>

        {navLinks}

        <div className="p-3 border-t border-zinc-800/90 space-y-3">
          <div className="rounded-lg bg-[#111114] border border-zinc-800 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-zinc-200 truncate">
                {profile.full_name}
              </p>
              <Badge variant={isOwnerRole ? 'emerald' : 'sky'}>
                {isOwnerRole ? 'Owner' : 'Sub-Admin'}
              </Badge>
            </div>
            {!isOwnerRole && (
              <p className="text-[11px] text-zinc-500 mt-1">
                Discount cap:{' '}
                {profile.can_apply_discount
                  ? `${profile.max_discount_percent}%`
                  : 'Disabled'}
              </p>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start text-zinc-400 hover:text-rose-300"
            onClick={handleSignOut}
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </Button>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-68 max-w-[85vw] flex flex-col bg-[#0C0C0E] border-r border-zinc-800">
            <div className="h-16 px-4 border-b border-zinc-800 flex items-center justify-between">
              <span className="font-bold text-sm truncate">
                {settings.cafe_name || 'Gaming Cafe'}
              </span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileOpen(false)}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            {navLinks}
            <div className="p-3 border-t border-zinc-800">
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-start text-zinc-400"
                onClick={handleSignOut}
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Status Bar */}
        <header className="h-16 border-b border-zinc-800/90 bg-[#0C0C0E]/95 backdrop-blur px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="lg:hidden font-bold text-sm truncate">
                {settings.cafe_name || 'Gaming Cafe'}
              </span>
              <div className="hidden sm:flex items-center gap-2 text-xs">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-medium',
                    realtimeStatus === 'SUBSCRIBED'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : realtimeStatus === 'ERROR'
                        ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                        : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  )}
                >
                  <Radio className="h-3 w-3" />
                  {realtimeStatus === 'SUBSCRIBED'
                    ? 'LIVE SYNC'
                    : realtimeStatus === 'ERROR'
                      ? 'SYNC ISSUE'
                      : 'CONNECTING'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="font-mono text-sm sm:text-base font-semibold tabular-nums text-zinc-200 bg-[#111114] border border-zinc-800 px-3 py-1 rounded-md">
              {clockText || '--:--:--'}
            </div>
            <div className="lg:hidden">
              <Badge variant={isOwnerRole ? 'emerald' : 'sky'}>
                {isOwnerRole ? 'Owner' : 'Staff'}
              </Badge>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
