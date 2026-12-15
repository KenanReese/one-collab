import * as store from "../store.js";
import { feeCents } from "./fees.js";

/**
 * Mock payment provider: moves money between in-app demo wallets using
 * atomic balance updates. Used automatically when no STRIPE_SECRET_KEY is set.
 */
export const mockProvider = {
  name: "mock",

  config() {
    return { provider: "mock", publishableKey: null };
  },

  async accountStatus() {
    // Demo wallets need no onboarding.
    return { provider: "mock", ready: true, payoutsEnabled: true, detailsSubmitted: true };
  },

  async onboardingLink() {
    throw store.httpError(400, "Payout onboarding isn't needed in demo mode.");
  },

  async accountSession() {
    throw store.httpError(400, "Payout onboarding isn't needed in demo mode.");
  },

  async paymentMethodSetupSession() {
    throw store.httpError(400, "Card setup is available when Stripe payments are enabled.");
  },

  async paymentMethods() {
    return { methods: [] };
  },

  async beginFunding({ collab, payer }) {
    const updated = await store.adjustBalance(payer.id, -collab.amountCents);
    if (!updated) {
      throw store.httpError(402, "Insufficient wallet balance to lock this collab. Top up your OC wallet.");
    }
    return { funded: true, meta: { provider: "mock" } };
  },

  async confirmFunding({ collab }) {
    return { funded: collab.status === "funded", meta: { provider: "mock" } };
  },

  async release({ collab, payee }) {
    const fee = feeCents(collab.payment.heldCents);
    await store.adjustBalance(payee.id, collab.payment.heldCents - fee);
    return { transferId: null, feeCents: fee };
  },

  async refund({ collab, payer }) {
    await store.adjustBalance(payer.id, collab.payment.heldCents);
    return { refundId: null };
  },

  /** Ticket purchase: instant wallet charge, host credited minus the platform fee. */
  async chargeTicket({ ticket, host, buyer }) {
    const updated = await store.adjustBalance(buyer.id, -ticket.price_cents);
    if (!updated) {
      throw store.httpError(402, "Insufficient wallet balance for this ticket. Top up your OC wallet.");
    }
    const fee = feeCents(ticket.price_cents);
    await store.adjustBalance(host.id, ticket.price_cents - fee);
    return { paid: true, meta: { provider: "mock", feeCents: fee } };
  },

  async confirmTicket({ ticket }) {
    return { paid: ticket.status === "paid" || ticket.status === "redeemed", meta: { provider: "mock" } };
  },

  async handleWebhook() {
    throw store.httpError(400, "Webhooks are not supported in demo mode.");
  },
};
