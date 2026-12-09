import type { Profile } from '@/types/database';

export type NavRouteKey =
  | 'floor'
  | 'bookings'
  | 'customers'
  | 'announcements'
  | 'finance'
  | 'audit-logs'
  | 'settings';

export const OWNER_ONLY_ROUTES: string[] = [
  '/bookings',
  '/announcements',
  '/finance',
  '/audit-logs',
  '/settings',
];

export function isOwner(profile: Profile | null | undefined): boolean {
  return Boolean(profile && profile.is_active && profile.role === 'owner');
}

export function canAccessRoute(
  profile: Profile | null | undefined,
  pathname: string
): boolean {
  if (!profile || !profile.is_active) return false;
  if (profile.role === 'owner') return true;
  return !OWNER_ONLY_ROUTES.some(
    (restricted) => pathname === restricted || pathname.startsWith(`${restricted}/`)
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

  if (profile.role === 'owner') {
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
        error: `Sub-Admin discount capped at ${maxPct}%.`,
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
