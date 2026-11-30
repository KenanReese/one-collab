import express from "express";
import cors from "cors";
import * as store from "./store.js";
import * as social from "./social.js";
import { signToken, verifyToken, verifyPassword } from "./auth.js";
import { createPaymentProvider } from "./payments/index.js";
import { feePct } from "./payments/fees.js";

export function createApp({ payments = createPaymentProvider() } = {}) {
  const app = express();
  // Lock CORS to the real website origin(s) in production, e.g. CORS_ORIGIN=https://onecollab.app
  const corsOrigin = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",").map((s) => s.trim())
    : true;
  app.use(cors({ origin: corsOrigin }));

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

  app.use(express.json({ limit: "12mb" })); // allows base64 image uploads
  app.use("/uploads", express.static(social.UPLOADS_DIR));

  // ---------- helpers ----------

  async function auth(req, res, next) {
    try {
      const header = req.headers.authorization ?? "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : null;
      const userId = token ? verifyToken(token) : null;
      const user = userId ? await store.getUser(userId) : null;
      if (!user) return res.status(401).json({ error: "Sign in required." });
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  }

  async function loadCollab(req, res, next) {
    try {
      const collab = await store.getCollab(req.params.id);
      if (!collab) return res.status(404).json({ error: "Collab not found." });
      if (!store.roleOf(collab, req.user)) {
        return res.status(403).json({ error: "You are not part of this collab." });
      }
      req.collab = collab;
      next();
    } catch (err) {
      next(err);
    }
  }

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  // ---------- routes ----------

  app.get("/api/health", (_req, res) => res.json({ ok: true, service: "one-collab-api" }));

  app.post(
    "/api/auth/register",
    wrap(async (req, res) => {
      const { name, email, password, handle } = req.body ?? {};
      if (!name || !email || !password) {
        throw store.httpError(400, "name, email and password are required.");
      }
      if (String(password).length < 8) {
        throw store.httpError(400, "Password must be at least 8 characters.");
      }
      const user = await store.createUser({ name, email, password, handle });
      res.status(201).json({ token: signToken(user.id), user: me(user) });
    })
  );

  app.post(
    "/api/auth/login",
    wrap(async (req, res) => {
      const { email, password } = req.body ?? {};
      const user = email ? await store.findUserByEmail(email) : null;
      if (!user || !password || !(await verifyPassword(password, user.passwordHash))) {
        throw store.httpError(401, "Invalid email or password.");
      }
      res.json({ token: signToken(user.id), user: me(user) });
    })
  );

  app.get("/api/users/me", auth, (req, res) => res.json({ user: me(req.user) }));

  // ---------- social ----------

  app.patch(
    "/api/users/me",
    auth,
    wrap(async (req, res) => {
      const { bio, name, avatarBase64 } = req.body ?? {};
      let avatarUrl = null;
      if (avatarBase64) avatarUrl = social.saveImage(avatarBase64).url;
      const user = await social.updateProfile(req.user.id, {
        bio: typeof bio === "string" ? bio.slice(0, 300) : null,
        name: typeof name === "string" && name.trim() ? name.trim() : null,
        avatarUrl,
      });
      res.json({ user: { ...user, balanceCents: req.user.balanceCents } });
    })
  );

  app.get(
    "/api/users/search",
    auth,
    wrap(async (req, res) => {
      const q = (req.query.q ?? "").toString().trim();
      if (!q) return res.json({ users: [] });
      res.json({ users: await social.searchUsers(q, req.user.id) });
    })
  );

  app.post(
    "/api/uploads",
    auth,
    wrap(async (req, res) => {
      res.status(201).json(social.saveImage(req.body?.imageBase64));
    })
  );

  app.get(
    "/api/feed",
    auth,
    wrap(async (req, res) => {
      res.json({ posts: await social.feed(req.user.id) });
    })
  );

  app.post(
    "/api/posts",
    auth,
    wrap(async (req, res) => {
      const { imageBase64, imageUrl, caption } = req.body ?? {};
      const url = imageBase64 ? social.saveImage(imageBase64).url : imageUrl;
      res.status(201).json({ post: await social.createPost(req.user.id, { imageUrl: url, caption }) });
    })
  );

  app.delete(
    "/api/posts/:id",
    auth,
    wrap(async (req, res) => {
      await social.deletePost(req.user.id, req.params.id);
      res.json({ ok: true });
    })
  );

  app.get(
    "/api/profiles/:id",
    auth,
    wrap(async (req, res) => {
      res.json(await social.getProfile(req.params.id, req.user.id));
    })
  );

  app.post(
    "/api/profiles/:id/follow",
    auth,
    wrap(async (req, res) => {
      await social.follow(req.user.id, req.params.id);
      res.json(await social.getProfile(req.params.id, req.user.id));
    })
  );

  app.post(
    "/api/profiles/:id/unfollow",
    auth,
    wrap(async (req, res) => {
      await social.unfollow(req.user.id, req.params.id);
      res.json(await social.getProfile(req.params.id, req.user.id));
    })
  );

  app.get(
    "/api/messages",
    auth,
    wrap(async (req, res) => {
      res.json({ conversations: await social.conversations(req.user.id) });
    })
  );

  app.get(
    "/api/messages/:userId",
    auth,
    wrap(async (req, res) => {
      res.json({ messages: await social.thread(req.user.id, req.params.userId) });
    })
  );

  app.post(
    "/api/messages/:userId",
    auth,
    wrap(async (req, res) => {
      res.status(201).json({ message: await social.sendMessage(req.user.id, req.params.userId, req.body?.body) });
    })
  );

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
    wrap(async (req, res) => {
      const { payeeEmail, title, description, amountCents, depositCents, scheduledAt, location } = req.body ?? {};
      if (!payeeEmail || !title || !amountCents || !scheduledAt) {
        throw store.httpError(400, "payeeEmail, title, amountCents and scheduledAt are required.");
      }
      const collab = await store.createCollab({
        payer: req.user,
        payeeEmail,
        title,
        description,
        amountCents: Number(amountCents),
        depositCents: Number(depositCents ?? amountCents),
        scheduledAt,
        location,
      });
      res.status(201).json({ collab: await store.collabView(collab, req.user) });
    })
  );

  app.get(
    "/api/collabs",
    auth,
    wrap(async (req, res) => {
      const collabs = await store.collabsForUser(req.user.id);
      res.json({ collabs: await Promise.all(collabs.map((c) => store.collabView(c, req.user))) });
    })
  );

  app.get(
    "/api/collabs/:id",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      res.json({ collab: await store.collabView(req.collab, req.user) });
    })
  );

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
      const collab = await store.acceptCollab(req.collab, req.user);
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/fund",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      store.assertCanFund(req.collab, req.user);
      const result = await payments.beginFunding({ collab: req.collab, payer: req.user });
      let collab = req.collab;
      if (result.funded) {
        collab = await store.markFunded(req.collab, req.user, result.meta);
      } else if (result.meta?.paymentIntentId) {
        await store.setPaymentMeta(req.collab.id, result.meta);
      }
      res.json({
        funded: result.funded,
        clientSecret: result.clientSecret ?? null,
        publishableKey: payments.config().publishableKey,
        collab: await store.collabView(collab, req.user),
      });
    })
  );

  app.post(
    "/api/collabs/:id/fund/confirm",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      let collab = req.collab;
      if (collab.status !== "funded") {
        store.assertCanFund(collab, req.user);
        const result = await payments.confirmFunding({ collab, payer: req.user });
        if (!result.funded) throw store.httpError(402, "Payment hasn't completed yet.");
        collab = await store.markFunded(collab, req.user, result.meta);
      }
      res.json({ funded: true, collab: await store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/checkin",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      const { token } = req.body ?? {};
      if (!token) throw store.httpError(400, "Scanned token is required.");
      let { collab, bothPresent } = await store.recordCheckIn(req.collab, req.user, token);
      if (bothPresent && (await store.claimRelease(collab.id))) {
        try {
          const payee = await store.getUser(collab.payeeId);
          const result = await payments.release({ collab, payee });
          collab = await store.markReleased(collab, result);
        } catch (err) {
          await store.revertRelease(collab.id);
          throw err;
        }
      }
      res.json({ collab: await store.collabView(collab, req.user) });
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
        const payer = await store.getUser(req.collab.payerId);
        const { refundId } = await payments.refund({ collab: req.collab, payer });
        refundMeta = { refunded: true, refundId };
      }
      const collab = await store.markCancelled(req.collab, req.user, refundMeta);
      res.json({ collab: await store.collabView(collab, req.user) });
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
