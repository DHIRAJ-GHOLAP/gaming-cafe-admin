"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarClock,
  Gamepad2,
  LayoutDashboard,
  ReceiptText,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { can, type Capability } from "@/lib/permissions";
import type { Profile } from "@/types/database";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  capability: Capability;
}

const NAV: NavItem[] = [
  { href: "/", label: "Live Floor", icon: LayoutDashboard, capability: "floor.view" },
  { href: "/sessions", label: "Sessions & Billing", icon: ReceiptText, capability: "session.manage" },
  { href: "/customers", label: "Customers", icon: Users, capability: "customers.view" },
  { href: "/settings", label: "Settings", icon: Settings, capability: "settings.view" },
];

const UPCOMING: { label: string; phase: string; icon: typeof LayoutDashboard; capability: Capability }[] = [
  { label: "Pre-Bookings", phase: "Ph 3", icon: CalendarClock, capability: "bookings.manage" },
  { label: "Finance", phase: "Ph 4", icon: ShieldAlert, capability: "finance.view" },
];

export function Sidebar({ profile }: { profile: Profile }) {
  const pathname = usePathname();
  const items = NAV.filter((item) => can(profile.role, item.capability));
  const upcoming = UPCOMING.filter((item) => can(profile.role, item.capability));

  return (
    <aside className="flex shrink-0 flex-col border-border bg-card/60 lg:h-[calc(100vh-0px)] lg:w-60 lg:border-r">
      <div className="hidden items-center gap-2.5 px-5 py-5 lg:flex">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10">
          <Gamepad2 className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="leading-tight">
          <p className="text-sm font-semibold tracking-tight">Cafe Command</p>
          <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-500">
            Ops console
          </p>
        </div>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b border-border px-2 py-2 lg:flex-col lg:overflow-visible lg:border-b-0 lg:px-3">
        {items.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-accent text-foreground"
                  : "text-zinc-400 hover:bg-accent/60 hover:text-foreground",
              )}
            >
              <Icon className={cn("h-4 w-4", active && "text-emerald-400")} />
              <span className="whitespace-nowrap">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="hidden flex-1 flex-col px-3 py-4 lg:flex">
        <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-600">
          Coming next
        </p>
        <div className="space-y-0.5">
          {upcoming.map((item) => (
            <div
              key={item.label}
              className="flex items-center gap-2.5 rounded-md px-3 py-1.5 text-xs text-zinc-600"
              title={`Ships in Phase ${item.phase.replace("Ph ", "")}`}
            >
              <item.icon className="h-3.5 w-3.5" />
              <span className="flex-1">{item.label}</span>
              <span className="rounded border border-border px-1 py-px text-[9px] tracking-wider">
                {item.phase}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="hidden border-t border-border px-5 py-4 text-[11px] text-zinc-500 lg:block">
        <p className="font-medium text-zinc-400">{profile.full_name}</p>
        <p className="uppercase tracking-[0.14em]">
          {profile.role === "owner" ? "Owner" : "Sub-Admin"}
        </p>
      </div>
    </aside>
  );
}
