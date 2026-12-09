import type { Profile, StaffRole } from '@/types/database';

export type NavRouteKey =
  | 'floor'
  | 'bookings'
  | 'customers'
  | 'kitchen'
  | 'announcements'
  | 'finance'
  | 'audit-logs'
  | 'settings';

/**
 * Pages each role can open.
 * owner     : everything
 * admin     : everything except finance and announcements
 * sub_admin : same as admin
 * manager   : floor, floor map, kitchen, customers
 * staff     : floor, floor map, kitchen
 * kitchen   : kitchen only
 */
const ROUTE_ACCESS: Record<StaffRole, string[]> = {
  owner: ['*'],
  admin: [
    '/',
    '/floor-map',
    '/kitchen',
    '/customers',
    '/bookings',
    '/feedback',
    '/audit-logs',
    '/settings',
  ],
  sub_admin: [
    '/',
    '/floor-map',
    '/kitchen',
    '/customers',
    '/bookings',
    '/feedback',
    '/audit-logs',
    '/settings',
  ],
  manager: ['/', '/floor-map', '/kitchen', '/customers'],
  staff: ['/', '/floor-map', '/kitchen'],
  kitchen: ['/kitchen'],
};

export const ROLE_LABELS: Record<StaffRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  sub_admin: 'Sub-admin',
  manager: 'Manager',
  staff: 'Staff',
  kitchen: 'Kitchen',
};

export function isOwner(profile: Profile | null | undefined): boolean {
  return Boolean(profile && profile.is_active && profile.role === 'owner');
}

/** Owner and admin share the day-to-day powers (discounts, long extensions). */
export function isAdminLevel(profile: Profile | null | undefined): boolean {
  return Boolean(
    profile && profile.is_active && (profile.role === 'owner' || profile.role === 'admin')
  );
}

export function isKitchen(profile: Profile | null | undefined): boolean {
  return Boolean(profile && profile.is_active && profile.role === 'kitchen');
}

/** The page a role lands on after sign-in, and after a blocked route. */
export function homeRouteFor(profile: Profile | null | undefined): string {
  return isKitchen(profile) ? '/kitchen' : '/';
}

function matchesRoute(pathname: string, route: string): boolean {
  if (route === '/') return pathname === '/';
  return pathname === route || pathname.startsWith(`${route}/`);
}

export function canAccessRoute(
  profile: Profile | null | undefined,
  pathname: string
): boolean {
  if (!profile || !profile.is_active) return false;
  const allowed = ROUTE_ACCESS[profile.role] ?? [];
  if (allowed.includes('*')) return true;
  return allowed.some((route) => matchesRoute(pathname, route));
}

export function canAccessSettings(profile: Profile | null | undefined): boolean {
  return canAccessRoute(profile, '/settings');
}

/** Only the owner changes hourly rates. */
export function canManagePricing(profile: Profile | null | undefined): boolean {
  return isOwner(profile);
}

/** Only the owner changes the WhatsApp API keys. */
export function canManageWhatsApp(profile: Profile | null | undefined): boolean {
  return isOwner(profile);
}

/** Only the owner sends announcements. */
export function canAnnounce(profile: Profile | null | undefined): boolean {
  return isOwner(profile);
}

/** Owner and admin can set another staff member's password. */
export function canResetStaffPassword(
  profile: Profile | null | undefined
): boolean {
  return Boolean(
    profile && profile.is_active && (profile.role === 'owner' || profile.role === 'admin')
  );
}

export function validateDiscountForStaff(params: {
  profile: Profile;
  discountType: 'flat' | 'percent';
  discountValue: number;
  grossTotal: number;
}): { allowed: boolean; error?: string } {
  const { profile, discountType, discountValue, grossTotal } = params;

  if (discountValue <= 0) {
    return { allowed: true };
  }

  if (isAdminLevel(profile)) {
    return { allowed: true };
  }

  if (!profile.can_apply_discount) {
    return {
      allowed: false,
      error: 'Your staff account is not permitted to apply discounts.',
    };
  }

  const maxPct = Number(profile.max_discount_percent) || 0;
  if (discountType === 'percent') {
    if (discountValue > maxPct) {
      return {
        allowed: false,
        error: `Discount capped at ${maxPct}%.`,
      };
    }
    return { allowed: true };
  }

  if (grossTotal <= 0) {
    return {
      allowed: false,
      error: 'Cannot apply flat discount when subtotal is zero.',
    };
  }

  const effectivePct = (discountValue / grossTotal) * 100;
  if (effectivePct > maxPct) {
    return {
      allowed: false,
      error: `Flat discount (${effectivePct.toFixed(1)}%) exceeds your ${maxPct}% cap.`,
    };
  }

  return { allowed: true };
}
