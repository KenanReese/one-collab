import * as store from "../store.js";
import { feeCents } from "./fees.js";

/**
 * Mock payment provider: moves money between in-app demo wallets.
 * Used automatically when no STRIPE_SECRET_KEY is configured.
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

  async beginFunding({ collab, payer }) {
    if (payer.balanceCents < collab.amountCents) {
      throw store.httpError(402, "Insufficient wallet balance to lock this collab. Top up your OC wallet.");
    }
    payer.balanceCents -= collab.amountCents;
    store.save();
    return { funded: true, meta: { provider: "mock" } };
  },

  async confirmFunding({ collab }) {
    return { funded: collab.status === "funded", meta: { provider: "mock" } };
  },

  async release({ collab, payee }) {
    const fee = feeCents(collab.payment.heldCents);
    payee.balanceCents += collab.payment.heldCents - fee;
    store.save();
    return { transferId: null, feeCents: fee };
  },

  async refund({ collab, payer }) {
    payer.balanceCents += collab.payment.heldCents;
    store.save();
    return { refundId: null };
  },

  async handleWebhook() {
    throw store.httpError(400, "Webhooks are not supported in demo mode.");
  },
};
