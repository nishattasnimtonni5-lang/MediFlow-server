import env from '../config/env.js';

const normalizeOrigin = (origin: string): string =>
  origin.trim().replace(/\/+$/, '');

/** All client origins configured in the comma-separated CLIENT_URL value. */
export const getClientOrigins = (): string[] =>
  env.CLIENT_URL.split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

/**
 * Resolve the single client origin to hand to third-party services such as
 * Stripe's success_url/cancel_url.  CLIENT_URL may hold a comma-separated
 * allowlist (for CORS), which is not a valid URL on its own.  Prefer the
 * browser's Origin when it is allowlisted, otherwise fall back to the first
 * configured origin.
 */
export const resolveClientUrl = (requestOrigin?: string | null): string => {
  const origins = getClientOrigins();
  const normalizedRequestOrigin = requestOrigin
    ? normalizeOrigin(requestOrigin)
    : '';

  if (normalizedRequestOrigin && origins.includes(normalizedRequestOrigin)) {
    return normalizedRequestOrigin;
  }

  return origins[0] ?? 'http://localhost:3000';
};
