import dotenv from 'dotenv';

dotenv.config();

interface EnvConfig {
  PORT: number;
  NODE_ENV: 'development' | 'production' | 'test';
  BETTER_AUTH_SECRET: string;
  /**
   * Comma-separated list of allowed client origins.  CORS accepts every entry;
   * payment redirects use the request Origin when allowlisted, otherwise the
   * first entry.
   */
  CLIENT_URL: string;
  /** Optional JWT signing secret; falls back to BETTER_AUTH_SECRET when unset. */
  JWT_SECRET: string;
  /** Set at startup; throws if missing */
  STRIPE_SECRET_KEY: string;
  /**
   * Optional at startup but required at runtime for webhook verification.
   * Not throwing here lets the server boot and other endpoints work even
   * before the webhook endpoint is configured in the Stripe Dashboard.
   */
  STRIPE_WEBHOOK_SECRET: string;
  /**
   * Optional at startup but required at runtime for the AI health assistant.
   * Not throwing here lets the server boot and all other endpoints work even
   * before Gemini credentials are configured.
   */
  GEMINI_API_KEY: string;
  /** Gemini model name (for example gemini-3.5-flash-lite). */
  GEMINI_MODEL: string;
  /** Request timeout in milliseconds for Gemini calls. */
  GEMINI_TIMEOUT_MS: number;
  /** Google OAuth client for Calendar / Meet — separate from Better Auth login */
  GOOGLE_CALENDAR_CLIENT_ID: string;
  GOOGLE_CALENDAR_CLIENT_SECRET: string;
  /** Must match exactly the URI registered in Google Cloud Console */
  GOOGLE_CALENDAR_REDIRECT_URI: string;
  /**
   * 32-byte (256-bit) key for encrypting Google OAuth tokens at rest.
   * Provide as 64-char hex or 44-char base64. Required for Calendar to work.
   * Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   */
  GOOGLE_TOKEN_ENCRYPTION_KEY: string;
  /** Default average consultation time in minutes used for queue wait estimates */
  QUEUE_AVERAGE_CONSULTATION_MINUTES: number;
}

const requireEnv = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not defined`);
  }
  return value;
};

const parsePositiveInteger = (
  name: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number => {
  const raw = process.env[name]?.trim();
  if (!raw) {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    return fallback;
  }
  return parsed;
};

const env: EnvConfig = {
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV:
    (process.env.NODE_ENV as EnvConfig['NODE_ENV']) || 'development',
  BETTER_AUTH_SECRET: requireEnv('BETTER_AUTH_SECRET'),
  CLIENT_URL: process.env.CLIENT_URL?.trim() || 'http://localhost:3000',
  JWT_SECRET: process.env.JWT_SECRET?.trim() || '',
  STRIPE_SECRET_KEY: requireEnv('STRIPE_SECRET_KEY'),
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? '',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY?.trim() ?? '',
  GEMINI_MODEL: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  GEMINI_TIMEOUT_MS: parsePositiveInteger(
    'GEMINI_TIMEOUT_MS',
    30000,
    1000,
    120000,
  ),
  GOOGLE_CALENDAR_CLIENT_ID: process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim() ?? '',
  GOOGLE_CALENDAR_CLIENT_SECRET: process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim() ?? '',
  GOOGLE_CALENDAR_REDIRECT_URI:
    process.env.GOOGLE_CALENDAR_REDIRECT_URI?.trim() ||
    'http://localhost:3000/dashboard/operator/schedule',
  GOOGLE_TOKEN_ENCRYPTION_KEY:
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim() ?? '',
  QUEUE_AVERAGE_CONSULTATION_MINUTES: parsePositiveInteger(
    'QUEUE_AVERAGE_CONSULTATION_MINUTES',
    10,
    1,
    240,
  ),
};

// ── Startup warnings for optional-but-important configuration ────────────────
(function warnMissingConfig() {
  const calendarVars = [
    'GOOGLE_CALENDAR_CLIENT_ID',
    'GOOGLE_CALENDAR_CLIENT_SECRET',
    'GOOGLE_TOKEN_ENCRYPTION_KEY',
  ];
  const missing = calendarVars.filter(
    (name) => !process.env[name]?.trim(),
  );
  if (missing.length > 0) {
    console.warn(
      '[config] Google Calendar integration DISABLED — missing env vars:',
      missing.join(', '),
    );
    console.warn(
      '[config] Online appointment Meet links will not be generated until these are set.',
    );
  }
})();

export default env;
