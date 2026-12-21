import dotenv from 'dotenv';

dotenv.config();

interface EnvConfig {
  PORT: number;
  NODE_ENV: 'development' | 'production' | 'test';
  BETTER_AUTH_SECRET: string;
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
  /** Gemini model name (for example gemini-2.5-flash). */
  GEMINI_MODEL: string;
  /** Request timeout in milliseconds for Gemini calls. */
  GEMINI_TIMEOUT_MS: number;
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
  GEMINI_MODEL: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
  GEMINI_TIMEOUT_MS: parsePositiveInteger(
    'GEMINI_TIMEOUT_MS',
    30000,
    1000,
    120000,
  ),
};

export default env;
