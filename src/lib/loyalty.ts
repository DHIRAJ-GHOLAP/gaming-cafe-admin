/** Customer loyalty ranks. A rank is reached after this many completed visits. */
export type LoyaltyTier = 'New' | 'Bronze' | 'Silver' | 'Gold';

export const LOYALTY_TIER_VISITS = {
  Bronze: 7,
  Silver: 20,
  Gold: 50,
} as const;

function toVisits(visits: number): number {
  return Math.max(0, Math.floor(Number(visits) || 0));
}

export function getLoyaltyTier(visits: number): LoyaltyTier {
  const v = toVisits(visits);
  if (v >= LOYALTY_TIER_VISITS.Gold) return 'Gold';
  if (v >= LOYALTY_TIER_VISITS.Silver) return 'Silver';
  if (v >= LOYALTY_TIER_VISITS.Bronze) return 'Bronze';
  return 'New';
}

/** The next rank and how many more visits are needed. null at Gold. */
export function getNextLoyaltyTier(
  visits: number
): { tier: LoyaltyTier; visitsNeeded: number } | null {
  const v = toVisits(visits);
  if (v < LOYALTY_TIER_VISITS.Bronze) {
    return { tier: 'Bronze', visitsNeeded: LOYALTY_TIER_VISITS.Bronze - v };
  }
  if (v < LOYALTY_TIER_VISITS.Silver) {
    return { tier: 'Silver', visitsNeeded: LOYALTY_TIER_VISITS.Silver - v };
  }
  if (v < LOYALTY_TIER_VISITS.Gold) {
    return { tier: 'Gold', visitsNeeded: LOYALTY_TIER_VISITS.Gold - v };
  }
  return null;
}

/** Short label that shows the rank with the visit count, e.g. "Silver · 20 visits". */
export function tierRankLabel(visits: number): string {
  const v = toVisits(visits);
  const tier = getLoyaltyTier(v);
  if (tier === 'New') return 'New customer';
  return `${tier} · ${v} visit${v === 1 ? '' : 's'}`;
}
