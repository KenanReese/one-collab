import { mockProvider } from "./mock.js";
import { createStripeProvider } from "./stripe.js";

/**
 * Select the payment provider:
 * - STRIPE_SECRET_KEY set -> real Stripe Connect (test or live mode per key)
 * - otherwise -> mock demo wallets
 */
export function createPaymentProvider() {
  if (process.env.STRIPE_SECRET_KEY) {
    return createStripeProvider();
  }
  return mockProvider;
}
