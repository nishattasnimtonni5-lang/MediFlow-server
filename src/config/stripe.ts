import Stripe from 'stripe';

let stripeInstance: Stripe | null = null;

/**
 * Returns the singleton Stripe client, initialised lazily on first use.
 * Throws at startup (not at import time) if the secret key is missing so the
 * server fails fast with a clear error message rather than a cryptic undefined.
 */
export function getStripe(): Stripe {
  if (!stripeInstance) {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    if (!key) {
      throw new Error(
        'STRIPE_SECRET_KEY is not set in environment variables',
      );
    }
    // Omit apiVersion so the installed Stripe SDK (^23.4.0) uses its own
    // default, which is guaranteed compatible with this version.  The old
    // value '2026-12-16.endive' is not a valid Stripe API version and made
    // client construction fail.
    stripeInstance = new Stripe(key, {
      typescript: true,
    });
  }
  return stripeInstance;
}
