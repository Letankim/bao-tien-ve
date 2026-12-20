export const MAX_BODY_BYTES = 65_536;
export const MAX_SHOPS_PER_USER = 20;
export const MAX_BOTS_PER_SHOP = 10;
export const MAX_GROUPS_PER_SHOP = 30;
export const MAX_VA_PER_SHOP = 100;

export const CASSO_MAX_AGE_MS = 5 * 60 * 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const LINK_CODE_TTL_MS = 30 * 60 * 1000;

export const RATE_LIMITS = {
  login: { limit: 10, windowMs: 15 * 60_000 },
  register: { limit: 5, windowMs: 15 * 60_000 },
  revealKey: { limit: 20, windowMs: 10 * 60_000 },
  testIngest: { limit: 30, windowMs: 60_000 },
  ingestIos: { limit: 120, windowMs: 60_000 },
} as const;
