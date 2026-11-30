import express from "express";
import cors from "cors";
import * as store from "./store.js";
import { createPaymentProvider } from "./payments/index.js";
import { feePct } from "./payments/fees.js";

export function createApp({ payments = createPaymentProvider() } = {}) {
  const app = express();
  app.use(cors());

  // Stripe webhooks need the raw body for signature verification — mount before express.json().
  app.post("/api/webhooks/stripe", express.raw({ type: "application/json" }), async (req, res) => {
    try {
      const result = await payments.handleWebhook(req.body, req.headers["stripe-signature"]);
      res.json(result);
    } catch (err) {
      console.error("Webhook error:", err.message);
      res.status(400).json({ error: err.message });
    }
  });

  app.use(express.json());

  // ---------- helpers ----------

  function auth(req, res, next) {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    const user = token ? store.userForToken(token) : null;
    if (!user) return res.status(401).json({ error: "Sign in required." });
    req.user = user;
    next();
  }

  function loadCollab(req, res, next) {
    const collab = store.getCollab(req.params.id);
    if (!collab) return res.status(404).json({ error: "Collab not found." });
    if (!store.roleOf(collab, req.user)) {
      return res.status(403).json({ error: "You are not part of this collab." });
    }
    req.collab = collab;
    next();
  }

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  // ---------- routes ----------

  app.get("/api/health", (_req, res) => res.json({ ok: true, service: "one-collab-api" }));

  app.post(
    "/api/auth/register",
    wrap((req, res) => {
      const { name, email, password, handle } = req.body ?? {};
      if (!name || !email || !password) {
        throw store.httpError(400, "name, email and password are required.");
      }
      const user = store.createUser({ name, email, password, handle });
      const token = store.issueToken(user.id);
      res.status(201).json({ token, user: me(user) });
    })
  );

  app.post(
    "/api/auth/login",
    wrap((req, res) => {
      const { email, password } = req.body ?? {};
      const user = email ? store.findUserByEmail(email) : null;
      if (!user || user.password !== password) {
        throw store.httpError(401, "Invalid email or password.");
      }
      const token = store.issueToken(user.id);
      res.json({ token, user: me(user) });
    })
  );

  app.get("/api/users/me", auth, (req, res) => res.json({ user: me(req.user) }));

  // ---------- payments ----------

  app.get("/api/payments/config", (_req, res) => {
    res.json({ ...payments.config(), platformFeePct: feePct() });
  });

  app.get(
    "/api/payments/status",
    auth,
    wrap(async (req, res) => {
      res.json(await payments.accountStatus(req.user));
    })
  );

  app.post(
    "/api/payments/connect",
    auth,
    wrap(async (req, res) => {
      const { returnUrl, refreshUrl } = req.body ?? {};
      const base = process.env.WEB_BASE_URL ?? "http://localhost:3000";
      const link = await payments.onboardingLink(req.user, {
        returnUrl: returnUrl ?? `${base}/dashboard?connect=return`,
        refreshUrl: refreshUrl ?? `${base}/dashboard?connect=refresh`,
      });
      res.json(link);
    })
  );

  app.post(
    "/api/payments/account-session",
    auth,
    wrap(async (req, res) => {
      res.json(await payments.accountSession(req.user));
    })
  );

  // ---------- collabs ----------

  app.post(
    "/api/collabs",
    auth,
    wrap((req, res) => {
      const { payeeEmail, title, description, amountCents, depositCents, scheduledAt, location } = req.body ?? {};
      if (!payeeEmail || !title || !amountCents || !scheduledAt) {
        throw store.httpError(400, "payeeEmail, title, amountCents and scheduledAt are required.");
      }
      const collab = store.createCollab({
        payer: req.user,
        payeeEmail,
        title,
        description,
        amountCents: Number(amountCents),
        depositCents: Number(depositCents ?? amountCents),
        scheduledAt,
        location,
      });
      res.status(201).json({ collab: store.collabView(collab, req.user) });
    })
  );

  app.get("/api/collabs", auth, (req, res) => {
    const collabs = store.collabsForUser(req.user.id).map((c) => store.collabView(c, req.user));
    res.json({ collabs });
  });

  app.get("/api/collabs/:id", auth, loadCollab, (req, res) => {
    res.json({ collab: store.collabView(req.collab, req.user) });
  });

  app.post(
    "/api/collabs/:id/accept",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      // With real payments the payee must be able to receive the payout before committing.
      const status = await payments.accountStatus(req.user);
      if (!status.payoutsEnabled) {
        throw store.httpError(409, "Finish payout setup before accepting so the money has somewhere to go.");
      }
      res.json({ collab: store.collabView(store.acceptCollab(req.collab, req.user), req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/fund",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      store.assertCanFund(req.collab, req.user);
      const result = await payments.beginFunding({ collab: req.collab, payer: req.user });
      if (result.funded) {
        store.markFunded(req.collab, req.user, result.meta);
      }
      res.json({
        funded: result.funded,
        clientSecret: result.clientSecret ?? null,
        publishableKey: payments.config().publishableKey,
        collab: store.collabView(req.collab, req.user),
      });
    })
  );

  app.post(
    "/api/collabs/:id/fund/confirm",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      if (req.collab.status !== "funded") {
        store.assertCanFund(req.collab, req.user);
        const result = await payments.confirmFunding({ collab: req.collab, payer: req.user });
        if (result.funded) {
          store.markFunded(req.collab, req.user, result.meta);
        } else {
          throw store.httpError(402, "Payment hasn't completed yet.");
        }
      }
      res.json({ funded: true, collab: store.collabView(req.collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/checkin",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      const { token } = req.body ?? {};
      if (!token) throw store.httpError(400, "Scanned token is required.");
      const { collab, bothPresent } = store.recordCheckIn(req.collab, req.user, token);
      if (bothPresent && collab.status === "funded") {
        const payee = store.getUser(collab.payeeId);
        const result = await payments.release({ collab, payee });
        store.markReleased(collab, result);
      }
      res.json({ collab: store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/cancel",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      store.assertCanCancel(req.collab, req.user);
      let refundMeta = { refunded: false };
      if (req.collab.payment.heldCents > 0) {
        const payer = store.getUser(req.collab.payerId);
        const { refundId } = await payments.refund({ collab: req.collab, payer });
        refundMeta = { refunded: true, refundId };
      }
      res.json({ collab: store.collabView(store.markCancelled(req.collab, req.user, refundMeta), req.user) });
    })
  );

  // ---------- errors ----------

  app.use((err, _req, res, _next) => {
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: err.message ?? "Something went wrong." });
  });

  return app;
}

function me(user) {
  return { ...store.publicUser(user), balanceCents: user.balanceCents };
}
