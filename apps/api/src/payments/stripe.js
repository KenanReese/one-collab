import Stripe from "stripe";
import * as store from "../store.js";
import { feeCents } from "./fees.js";

/**
 * Stripe Connect provider — real money movement, fully in-app UX:
 * - Payer funds a collab with a PaymentIntent (card entry via Elements/PaymentSheet in OC's UI).
 * - Funds sit in the platform balance ("escrow") until both parties scan in.
 * - Release = Transfer to the payee's Express connected account, minus the OC platform fee.
 * - Cancel = Refund of the PaymentIntent.
 */
export function createStripeProvider() {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY ?? null;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET ?? null;

  async function ensureAccount(user) {
    if (user.stripeAccountId) return user.stripeAccountId;
    const account = await stripe.accounts.create({
      type: "express",
      email: user.email,
      business_type: "individual",
      capabilities: { transfers: { requested: true } },
      metadata: { ocUserId: user.id },
    });
    await store.setStripeAccount(user.id, account.id);
    user.stripeAccountId = account.id;
    return account.id;
  }

  async function ensureCustomer(user) {
    if (user.stripeCustomerId) return user.stripeCustomerId;
    const customer = await stripe.customers.create({
      email: user.email,
      name: user.name,
      metadata: { ocUserId: user.id },
    });
    await store.setStripeCustomer(user.id, customer.id);
    user.stripeCustomerId = customer.id;
    return customer.id;
  }

  return {
    name: "stripe",

    config() {
      return { provider: "stripe", publishableKey };
    },

    async accountStatus(user) {
      if (!user.stripeAccountId) {
        return { provider: "stripe", ready: false, payoutsEnabled: false, detailsSubmitted: false };
      }
      const account = await stripe.accounts.retrieve(user.stripeAccountId);
      return {
        provider: "stripe",
        ready: Boolean(account.payouts_enabled),
        payoutsEnabled: Boolean(account.payouts_enabled),
        detailsSubmitted: Boolean(account.details_submitted),
      };
    },

    async onboardingLink(user, { returnUrl, refreshUrl }) {
      const accountId = await ensureAccount(user);
      const link = await stripe.accountLinks.create({
        account: accountId,
        return_url: returnUrl,
        refresh_url: refreshUrl ?? returnUrl,
        type: "account_onboarding",
      });
      return { url: link.url };
    },

    /**
     * Account Session for Connect embedded components — lets the payout
     * onboarding form render inside OC's own pages instead of a redirect.
     */
    async accountSession(user) {
      const accountId = await ensureAccount(user);
      const accountSession = await stripe.accountSessions.create({
        account: accountId,
        components: {
          account_onboarding: { enabled: true },
        },
      });
      return { clientSecret: accountSession.client_secret };
    },

    async paymentMethodSetupSession(user) {
      const customerId = await ensureCustomer(user);
      const ephemeralKey = await stripe.ephemeralKeys.create(
        { customer: customerId },
        { apiVersion: "2024-06-20" }
      );
      const setupIntent = await stripe.setupIntents.create({
        customer: customerId,
        payment_method_types: ["card"],
        usage: "off_session",
        metadata: { ocUserId: user.id },
      });
      return {
        customerId,
        customerEphemeralKeySecret: ephemeralKey.secret,
        setupIntentClientSecret: setupIntent.client_secret,
      };
    },

    async paymentMethods(user) {
      const customerId = await ensureCustomer(user);
      const list = await stripe.paymentMethods.list({
        customer: customerId,
        type: "card",
        limit: 10,
      });
      return {
        methods: list.data.map((pm) => ({
          id: pm.id,
          brand: pm.card?.brand ?? "card",
          last4: pm.card?.last4 ?? "••••",
          funding: pm.card?.funding ?? "unknown",
          expMonth: pm.card?.exp_month ?? null,
          expYear: pm.card?.exp_year ?? null,
        })),
      };
    },

    async beginFunding({ collab, payer }) {
      // Reuse an in-flight PaymentIntent so abandoned checkouts can resume.
      if (collab.payment.paymentIntentId) {
        const existing = await stripe.paymentIntents.retrieve(collab.payment.paymentIntentId);
        if (existing.status === "succeeded") {
          return { funded: true, meta: { provider: "stripe", paymentIntentId: existing.id } };
        }
        if (!["canceled"].includes(existing.status)) {
          return {
            funded: false,
            clientSecret: existing.client_secret,
            meta: { provider: "stripe", paymentIntentId: existing.id },
          };
        }
      }
      const intent = await stripe.paymentIntents.create({
        amount: collab.amountCents,
        currency: "usd",
        automatic_payment_methods: { enabled: true },
        transfer_group: collab.id,
        metadata: { collabId: collab.id, payerId: payer.id },
      });
      return {
        funded: false,
        clientSecret: intent.client_secret,
        meta: { provider: "stripe", paymentIntentId: intent.id },
      };
    },

    async confirmFunding({ collab }) {
      if (!collab.payment.paymentIntentId) {
        throw store.httpError(409, "No payment has been started for this collab.");
      }
      const intent = await stripe.paymentIntents.retrieve(collab.payment.paymentIntentId);
      return {
        funded: intent.status === "succeeded",
        meta: { provider: "stripe", paymentIntentId: intent.id },
      };
    },

    async release({ collab, payee }) {
      if (!payee.stripeAccountId) {
        throw store.httpError(409, `${payee.name} hasn't finished payout setup yet.`);
      }
      const intent = await stripe.paymentIntents.retrieve(collab.payment.paymentIntentId);
      const fee = feeCents(collab.payment.heldCents);
      const transfer = await stripe.transfers.create({
        amount: collab.payment.heldCents - fee,
        currency: "usd",
        destination: payee.stripeAccountId,
        source_transaction: typeof intent.latest_charge === "string" ? intent.latest_charge : intent.latest_charge?.id,
        transfer_group: collab.id,
        metadata: { collabId: collab.id },
      });
      return { transferId: transfer.id, feeCents: fee };
    },

    async refund({ collab }) {
      const refund = await stripe.refunds.create({
        payment_intent: collab.payment.paymentIntentId,
      });
      return { refundId: refund.id };
    },

    /** Ticket purchase: PaymentIntent now; transfer to host on confirmation. */
    async chargeTicket({ ticket, event, buyer }) {
      if (ticket.payment_intent_id) {
        const existing = await stripe.paymentIntents.retrieve(ticket.payment_intent_id);
        if (existing.status === "succeeded") {
          return { paid: true, meta: { provider: "stripe", paymentIntentId: existing.id } };
        }
        if (existing.status !== "canceled") {
          return {
            paid: false,
            clientSecret: existing.client_secret,
            meta: { provider: "stripe", paymentIntentId: existing.id },
          };
        }
      }
      const intent = await stripe.paymentIntents.create({
        amount: ticket.price_cents,
        currency: "usd",
        automatic_payment_methods: { enabled: true },
        transfer_group: `event_${event.id}`,
        metadata: { ticketId: ticket.id, eventId: event.id, buyerId: buyer.id },
      });
      return {
        paid: false,
        clientSecret: intent.client_secret,
        meta: { provider: "stripe", paymentIntentId: intent.id },
      };
    },

    async confirmTicket({ ticket, host }) {
      if (ticket.status === "paid" || ticket.status === "redeemed") {
        return { paid: true, meta: { provider: "stripe" } };
      }
      if (!ticket.payment_intent_id) throw store.httpError(409, "No payment started for this ticket.");
      const intent = await stripe.paymentIntents.retrieve(ticket.payment_intent_id);
      if (intent.status !== "succeeded") return { paid: false, meta: { provider: "stripe" } };
      if (!host.stripeAccountId) throw store.httpError(409, "The host hasn't finished payout setup.");
      const fee = feeCents(ticket.price_cents);
      await stripe.transfers.create({
        amount: ticket.price_cents - fee,
        currency: "usd",
        destination: host.stripeAccountId,
        source_transaction: typeof intent.latest_charge === "string" ? intent.latest_charge : intent.latest_charge?.id,
        transfer_group: `event_${ticket.event_id}`,
        metadata: { ticketId: ticket.id },
      });
      return { paid: true, meta: { provider: "stripe", paymentIntentId: intent.id, feeCents: fee } };
    },

    /**
     * Webhook keeps collab status truthful even if the client disappears after paying.
     */
    async handleWebhook(rawBody, signature) {
      let event;
      if (webhookSecret) {
        event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
      } else {
        event = JSON.parse(rawBody.toString("utf8"));
      }
      if (event.type === "payment_intent.succeeded") {
        const intent = event.data.object;
        const collab = await store.getCollab(intent.metadata?.collabId);
        if (collab && collab.status === "accepted") {
          const payer = await store.getUser(collab.payerId);
          await store.markFunded(collab, payer, { provider: "stripe", paymentIntentId: intent.id });
        }
      }
      return { received: true };
    },
  };
}
