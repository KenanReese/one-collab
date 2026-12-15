import express from "express";
import cors from "cors";
import * as store from "./store.js";
import * as social from "./social.js";
import * as events from "./events.js";
import * as admin from "./admin.js";
import { searchMusic, cleanTrack } from "./music.js";
import { searchGifs } from "./gifs.js";
import { sendPush } from "./push.js";
import { signToken, verifyToken, verifyPassword } from "./auth.js";
import { createPaymentProvider } from "./payments/index.js";
import { feePct } from "./payments/fees.js";

const money = (cents) => `$${(cents / 100).toFixed(2)}`;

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

  app.use(express.json({ limit: "60mb" })); // allows base64 image + short video uploads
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

  function adminOnly(req, res, next) {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "Admin access required." });
    }
    next();
  }

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  // ---------- routes ----------

  app.get("/api/health", (_req, res) => res.json({ ok: true, service: "one-collab-api" }));

  app.post(
    "/api/auth/register",
    wrap(async (req, res) => {
      const { name, email, password, handle, kyc } = req.body ?? {};
      if (!name || !email || !password) {
        throw store.httpError(400, "name, email and password are required.");
      }
      if (String(password).length < 8) {
        throw store.httpError(400, "Password must be at least 8 characters.");
      }
      const user = await store.ensureAdminRole(await store.createUser({ name, email, password, handle, kyc }));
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
      await store.ensureAdminRole(user);
      res.json({ token: signToken(user.id), user: me(user) });
    })
  );

  app.get("/api/users/me", auth, (req, res) => res.json({ user: me(req.user) }));

  app.post(
    "/api/users/me/push-token",
    auth,
    wrap(async (req, res) => {
      await store.setPushToken(req.user.id, req.body?.token);
      res.json({ ok: true });
    })
  );

  app.post(
    "/api/users/me/kyc",
    auth,
    wrap(async (req, res) => {
      const user = await store.submitKyc(req.user.id, req.body?.kyc);
      res.json({ user: me(user) });
    })
  );

  app.post(
    "/api/wallet/add",
    auth,
    wrap(async (req, res) => {
      const amountCents = Number(req.body?.amountCents);
      if (!Number.isInteger(amountCents) || amountCents <= 0) {
        throw store.httpError(400, "amountCents must be a positive integer.");
      }
      const user = await store.adjustBalance(req.user.id, amountCents);
      if (!user) throw store.httpError(409, "Could not update wallet.");
      await store.addWalletTransaction(req.user.id, {
        type: "add",
        amountCents,
        note: "Added funds",
      });
      res.json({ user: me(user) });
    })
  );

  app.post(
    "/api/wallet/withdraw",
    auth,
    wrap(async (req, res) => {
      const amountCents = Number(req.body?.amountCents);
      if (!Number.isInteger(amountCents) || amountCents <= 0) {
        throw store.httpError(400, "amountCents must be a positive integer.");
      }
      const user = await store.adjustBalance(req.user.id, -amountCents);
      if (!user) throw store.httpError(402, "Insufficient OC wallet balance.");
      await store.addWalletTransaction(req.user.id, {
        type: "withdraw",
        amountCents,
        note: "Withdrawn funds",
      });
      res.json({ user: me(user) });
    })
  );

  app.get(
    "/api/wallet/transactions",
    auth,
    wrap(async (req, res) => {
      const limit = req.query.limit != null ? Number(req.query.limit) : 100;
      res.json({ transactions: await store.walletTransactionsForUser(req.user.id, limit) });
    })
  );

  // ---------- social ----------

  app.patch(
    "/api/users/me",
    auth,
    wrap(async (req, res) => {
      const { bio, name, handle, avatarBase64, accountType } = req.body ?? {};
      let avatarUrl = null;
      if (avatarBase64) avatarUrl = (await social.saveImage(avatarBase64)).url;
      const user = await social.updateProfile(req.user.id, {
        bio: typeof bio === "string" ? bio.slice(0, 300) : null,
        name: typeof name === "string" && name.trim() ? name.trim() : null,
        handle: typeof handle === "string" ? handle : null,
        accountType: typeof accountType === "string" ? accountType : null,
        avatarUrl,
      });
      res.json({ user: { ...user, balanceCents: req.user.balanceCents } });
    })
  );

  app.post(
    "/api/users/me/password",
    auth,
    wrap(async (req, res) => {
      const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
      const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
      if (!currentPassword || !newPassword) {
        throw store.httpError(400, "currentPassword and newPassword are required.");
      }
      if (newPassword.length < 8) {
        throw store.httpError(400, "New password must be at least 8 characters.");
      }
      if (currentPassword === newPassword) {
        throw store.httpError(400, "New password must be different from your current password.");
      }
      if (!(await verifyPassword(currentPassword, req.user.passwordHash))) {
        throw store.httpError(401, "Current password is incorrect.");
      }
      await store.updateUserPassword(req.user.id, newPassword);
      res.json({ ok: true });
    })
  );

  app.get(
    "/api/users/search",
    auth,
    wrap(async (req, res) => {
      const q = (req.query.q ?? "").toString().trim();
      const type = (req.query.type ?? "all").toString().trim().toLowerCase();
      if (!q) return res.json({ users: [] });
      res.json({ users: await social.searchUsers(q, req.user.id, type) });
    })
  );

  app.post(
    "/api/uploads",
    auth,
    wrap(async (req, res) => {
      res.status(201).json(await social.saveImage(req.body?.imageBase64));
    })
  );

  app.post(
    "/api/uploads/media",
    auth,
    wrap(async (req, res) => {
      res.status(201).json(await social.saveMedia(req.body?.mediaBase64));
    })
  );

  app.get(
    "/api/feed",
    auth,
    wrap(async (req, res) => {
      const scope = req.query.scope === "following" ? "following" : "all";
      res.json({ posts: await social.feed(req.user.id, { scope }) });
    })
  );

  app.post(
    "/api/posts",
    auth,
    wrap(async (req, res) => {
      const { imageBase64, imageUrl, caption, stickers, textLayers } = req.body ?? {};
      const url = imageBase64 ? (await social.saveMedia(imageBase64)).url : imageUrl;
      res
        .status(201)
        .json({ post: await social.createPost(req.user.id, { imageUrl: url, caption, stickers, textLayers }) });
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

  app.post(
    "/api/posts/:id/react",
    auth,
    wrap(async (req, res) => {
      res.json(await social.react(req.user.id, req.params.id, req.body?.kind));
    })
  );

  app.get(
    "/api/posts/:id/comments",
    auth,
    wrap(async (req, res) => {
      res.json({ comments: await social.commentsForPost(req.params.id, req.user.id) });
    })
  );

  app.post(
    "/api/posts/:id/comments",
    auth,
    wrap(async (req, res) => {
      res.status(201).json({ comment: await social.addComment(req.user.id, req.params.id, req.body?.body) });
    })
  );

  app.delete(
    "/api/comments/:id",
    auth,
    wrap(async (req, res) => {
      await social.deleteComment(req.user.id, req.params.id);
      res.json({ ok: true });
    })
  );

  // ---------- stories ----------

  app.post(
    "/api/stories",
    auth,
    wrap(async (req, res) => {
      const { mediaBase64, caption, stickers, music, track, musicStyle, textOverlay, textLayers } = req.body ?? {};
      res.status(201).json({
        story: await social.createStory(req.user.id, {
          mediaBase64,
          caption,
          stickers,
          music,
          track: cleanTrack(track),
          musicStyle,
          textOverlay,
          textLayers,
        }),
      });
    })
  );

  app.get(
    "/api/music/search",
    auth,
    wrap(async (req, res) => {
      res.json({ tracks: await searchMusic((req.query.q ?? "").toString()) });
    })
  );

  app.get(
    "/api/gifs/search",
    auth,
    wrap(async (req, res) => {
      res.json({ gifs: await searchGifs((req.query.q ?? "").toString()) });
    })
  );

  app.get(
    "/api/stories",
    auth,
    wrap(async (req, res) => {
      res.json({ groups: await social.storiesFeed(req.user.id) });
    })
  );

  app.get(
    "/api/stories/user/:id",
    auth,
    wrap(async (req, res) => {
      res.json({ stories: await social.storiesForUser(req.params.id, req.user.id) });
    })
  );

  app.delete(
    "/api/stories/:id",
    auth,
    wrap(async (req, res) => {
      await social.deleteStory(req.user.id, req.params.id);
      res.json({ ok: true });
    })
  );

  app.post(
    "/api/stories/:id/view",
    auth,
    wrap(async (req, res) => {
      await social.recordStoryView(req.params.id, req.user.id);
      res.json({ ok: true });
    })
  );

  app.get(
    "/api/stories/:id/views",
    auth,
    wrap(async (req, res) => {
      res.json({ viewers: await social.storyViewers(req.params.id, req.user.id) });
    })
  );

  app.post(
    "/api/stories/:id/reply",
    auth,
    wrap(async (req, res) => {
      const ownerId = await social.getStoryOwner(req.params.id);
      if (ownerId === req.user.id) throw store.httpError(400, "That's your own story.");
      const message = await social.sendMessage(req.user.id, ownerId, req.body?.body, req.params.id);
      const owner = await store.getUser(ownerId);
      sendPush(owner, `${req.user.name} replied to your story 💬`, message.body.slice(0, 120), {
        chatUserId: req.user.id,
      });
      res.status(201).json({ message });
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
      const message = await social.sendMessage(
        req.user.id,
        req.params.userId,
        req.body?.body,
        null,
        req.body?.mediaBase64,
        req.body?.mediaUrl,
        req.body?.mediaType
      );
      const recipient = await store.getUser(req.params.userId);
      const previewText =
        message.body?.slice(0, 120) ||
        (message.media?.type === "video"
          ? "Sent you a video 🎬"
          : message.media?.type === "gif"
          ? "Sent you a GIF ✨"
          : "Sent you a photo 📷");
      sendPush(recipient, `${req.user.name} 💬`, previewText, { chatUserId: req.user.id });
      res.status(201).json({ message });
    })
  );

  app.post(
    "/api/calls/start",
    auth,
    wrap(async (req, res) => {
      const peerId = typeof req.body?.peerId === "string" ? req.body.peerId : "";
      const type = req.body?.type === "voice" ? "voice" : req.body?.type === "video" ? "video" : null;
      if (!type) throw store.httpError(400, "type must be voice or video.");
      const call = await social.startCall(req.user.id, peerId, type);
      const recipient = await store.getUser(peerId);
      sendPush(
        recipient,
        `${req.user.name} is calling`,
        type === "video" ? "Incoming video call 🎥" : "Incoming voice call 📞",
        { chatUserId: req.user.id, callId: call.id, callType: call.type }
      );
      res.status(201).json({ call });
    })
  );

  app.post(
    "/api/calls/:id/join",
    auth,
    wrap(async (req, res) => {
      const call = await social.joinCall(req.params.id, req.user.id);
      res.json({ call });
    })
  );

  app.post(
    "/api/calls/:id/end",
    auth,
    wrap(async (req, res) => {
      const status = req.body?.status === "missed" ? "missed" : "ended";
      const call = await social.endCall(req.params.id, req.user.id, status);
      res.json({ call });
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

  app.post(
    "/api/payments/payment-method/setup-session",
    auth,
    wrap(async (req, res) => {
      res.json(await payments.paymentMethodSetupSession(req.user));
    })
  );

  app.get(
    "/api/payments/methods",
    auth,
    wrap(async (req, res) => {
      res.json(await payments.paymentMethods(req.user));
    })
  );

  // ---------- events & tickets ----------

  app.post(
    "/api/events",
    auth,
    wrap(async (req, res) => {
      // Hosts collect money, so they need somewhere for it to go.
      const status = await payments.accountStatus(req.user);
      if (!status.payoutsEnabled) {
        throw store.httpError(409, "Finish payout setup before selling tickets.");
      }
      const { title, description, imageBase64, imageUrl, startsAt, location, priceCents, gatePriceCents, capacity } =
        req.body ?? {};
      const url = imageBase64 ? (await social.saveImage(imageBase64)).url : imageUrl ?? null;
      const event = await events.createEvent(req.user, {
        title,
        description,
        imageUrl: url,
        startsAt,
        location,
        priceCents: Number(priceCents),
        gatePriceCents: gatePriceCents != null ? Number(gatePriceCents) : null,
        capacity: capacity != null ? Number(capacity) : null,
      });
      res.status(201).json({ event });
    })
  );

  app.get(
    "/api/events",
    auth,
    wrap(async (req, res) => {
      res.json({ events: await events.listEvents(req.user.id) });
    })
  );

  app.get(
    "/api/events/:id",
    auth,
    wrap(async (req, res) => {
      res.json({ event: await events.getEvent(req.params.id, req.user.id) });
    })
  );

  app.post(
    "/api/events/:id/tickets",
    auth,
    wrap(async (req, res) => {
      const event = await events.getEvent(req.params.id, req.user.id);
      let ticket = await events.createPendingTicket(event, req.user);
      const host = await store.getUser(event.host.id);
      const result = await payments.chargeTicket({ ticket, event, host, buyer: req.user });
      if (result.meta?.paymentIntentId) {
        await events.setTicketPaymentIntent(ticket.id, result.meta.paymentIntentId);
      }
      if (result.paid) {
        ticket = (await events.markTicketPaid(ticket.id, result.meta)) ?? ticket;
        sendPush(host, "Ticket sold 🎟️", `${req.user.name} bought a ${money(ticket.price_cents)} ticket to “${event.title}”.`, { eventId: event.id });
      }
      res.status(201).json({
        paid: result.paid,
        clientSecret: result.clientSecret ?? null,
        publishableKey: payments.config().publishableKey,
        ticket: events.ticketView(ticket),
        event: await events.getEvent(event.id, req.user.id),
      });
    })
  );

  app.post(
    "/api/tickets/:id/confirm",
    auth,
    wrap(async (req, res) => {
      const ticket = await events.getTicket(req.params.id);
      if (!ticket || ticket.buyer_id !== req.user.id) throw store.httpError(404, "Ticket not found.");
      const event = await events.getEvent(ticket.event_id, req.user.id);
      const host = await store.getUser(event.host.id);
      const result = await payments.confirmTicket({ ticket, event, host });
      if (!result.paid) throw store.httpError(402, "Payment hasn't completed yet.");
      const updated = (await events.markTicketPaid(ticket.id, result.meta)) ?? ticket;
      if (updated.status === "paid" && ticket.status === "pending") {
        sendPush(host, "Ticket sold 🎟️", `${req.user.name} bought a ${money(ticket.price_cents)} ticket to “${event.title}”.`, { eventId: event.id });
      }
      res.json({ paid: true, ticket: events.ticketView(updated), event: await events.getEvent(event.id, req.user.id) });
    })
  );

  app.get(
    "/api/tickets",
    auth,
    wrap(async (req, res) => {
      res.json({ tickets: await events.myTickets(req.user.id) });
    })
  );

  app.post(
    "/api/events/:id/redeem",
    auth,
    wrap(async (req, res) => {
      const result = await events.redeemTicket(req.user, req.params.id, req.body?.token);
      res.json(result);
    })
  );

  // ---------- collabs ----------

  app.post(
    "/api/collabs",
    auth,
    wrap(async (req, res) => {
      const { payeeEmail, title, description, amountCents, depositCents, scheduledAt, location, workflow, campaignBrief, contentPlatform } = req.body ?? {};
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
        workflow,
        campaign: { brief: campaignBrief, platform: contentPlatform },
      });
      const payee = await store.getUser(collab.payeeId);
      sendPush(payee, "New booking request 📩", `${req.user.name} wants to book “${collab.title}” for ${money(collab.amountCents)}.`, { collabId: collab.id });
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
      const payer = await store.getUser(collab.payerId);
      sendPush(payer, "Collab accepted ✅", `${req.user.name} accepted “${collab.title}”. Lock the deposit to secure it.`, { collabId: collab.id });
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/terms",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      const status = await payments.accountStatus(req.user);
      if (!status.payoutsEnabled) {
        throw store.httpError(409, "Finish payout setup before sending terms so payment can be released later.");
      }
      const collab = await store.proposeCollabTerms(req.collab, req.user, {
        title: req.body?.title,
        description: req.body?.description,
        amountCents: req.body?.amountCents,
        depositCents: req.body?.depositCents,
        scheduledAt: req.body?.scheduledAt,
        location: req.body?.location,
        campaignBrief: req.body?.campaignBrief,
        contentPlatform: req.body?.contentPlatform,
      });
      const payer = await store.getUser(collab.payerId);
      sendPush(
        payer,
        "Collab terms ready ✍️",
        `${req.user.name} sent final terms for “${collab.title}”. Accept to lock escrow.`,
        { collabId: collab.id }
      );
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/terms/accept",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      const collab = await store.acceptCollabTerms(req.collab, req.user);
      const payee = await store.getUser(collab.payeeId);
      sendPush(
        payee,
        "Terms accepted ✅",
        `${req.user.name} accepted the terms for “${collab.title}”. Escrow payment is being locked.`,
        { collabId: collab.id }
      );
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
        const payee = await store.getUser(collab.payeeId);
        sendPush(payee, "Deposit locked 🔒", `${money(collab.amountCents)} is secured in escrow for “${collab.title}”.`, { collabId: collab.id });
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
    "/api/collabs/:id/campaign/draft",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      const collab = await store.submitCampaignDraft(req.collab, req.user, {
        draftUrl: req.body?.draftUrl,
        draftNotes: req.body?.draftNotes,
      });
      const payer = await store.getUser(collab.payerId);
      sendPush(
        payer,
        "Draft ready for review 📝",
        `${req.user.name} submitted draft content for “${collab.title}”. Review before they publish.`,
        { collabId: collab.id }
      );
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/campaign/draft/review",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      const collab = await store.reviewCampaignDraft(req.collab, req.user, {
        approved: req.body?.approved !== false,
        feedback: req.body?.feedback,
      });
      const payee = await store.getUser(collab.payeeId);
      sendPush(
        payee,
        collab.campaign?.draftStatus === "approved" ? "Draft approved ✅" : "Draft needs changes ✍️",
        collab.campaign?.draftStatus === "approved"
          ? `Brand approved your draft for “${collab.title}”. You can now post and share the live link.`
          : `Brand requested draft changes for “${collab.title}”.`,
        { collabId: collab.id }
      );
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/campaign/share",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      const collab = await store.submitCampaignDelivery(req.collab, req.user, {
        deliverableUrl: req.body?.deliverableUrl,
        deliverableNotes: req.body?.deliverableNotes,
      });
      const payer = await store.getUser(collab.payerId);
      sendPush(
        payer,
        "Branded content shared 📣",
        `${req.user.name} shared deliverables for “${collab.title}”. Review and verify to release payment.`,
        { collabId: collab.id }
      );
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/campaign/verify",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      let collab = await store.verifyCampaignDelivery(req.collab, req.user, {
        approved: req.body?.approved !== false,
        feedback: req.body?.feedback,
      });
      if (store.isCampaignReadyForRelease(collab) && (await store.claimRelease(collab.id))) {
        try {
          const payee = await store.getUser(collab.payeeId);
          const result = await payments.release({ collab, payee });
          collab = await store.markReleased(collab, {
            ...result,
            note: "Branded content verified by both parties — payment released",
          });
          const payer = await store.getUser(collab.payerId);
          sendPush(
            payee,
            "You got paid 🎉",
            `${money(collab.amountCents - (collab.payment.feeCents ?? 0))} released for “${collab.title}”.`,
            { collabId: collab.id }
          );
          sendPush(payer, "Brand deal completed ✅", "Both sides verified the shared content and payment was released.", {
            collabId: collab.id,
          });
        } catch (err) {
          await store.revertRelease(collab.id);
          throw err;
        }
      }
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/checkin",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      if (req.collab.workflow === "brand_deal") {
        throw store.httpError(409, "Brand deals release after both sides verify shared content, not QR check-in.");
      }
      const { token } = req.body ?? {};
      if (!token) throw store.httpError(400, "Scanned token is required.");
      let { collab, bothPresent } = await store.recordCheckIn(req.collab, req.user, token);
      if (bothPresent && (await store.claimRelease(collab.id))) {
        try {
          const payee = await store.getUser(collab.payeeId);
          const result = await payments.release({ collab, payee });
          collab = await store.markReleased(collab, result);
          sendPush(payee, "You got paid 🎉", `${money(collab.amountCents - (collab.payment.feeCents ?? 0))} released for “${collab.title}”.`, { collabId: collab.id });
          const payer = await store.getUser(collab.payerId);
          sendPush(payer, "Collab completed ✅", `Both of you scanned in — payment for “${collab.title}” was released.`, { collabId: collab.id });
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
      const other = await store.getUser(collab.payerId === req.user.id ? collab.payeeId : collab.payerId);
      sendPush(other, "Collab cancelled", `“${collab.title}” was cancelled${refundMeta.refunded ? " — the deposit was refunded" : ""}.`, { collabId: collab.id });
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  // ---------- disputes ----------

  app.post(
    "/api/collabs/:id/dispute",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      const collab = await store.openDispute(req.collab, req.user, req.body?.reason);
      const other = await store.getUser(collab.payerId === req.user.id ? collab.payeeId : collab.payerId);
      sendPush(other, "Dispute opened ⚠️", `${req.user.name} reported a problem on “${collab.title}”. Escrow is frozen until it's resolved.`, { collabId: collab.id });
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/dispute/withdraw",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      const collab = await store.withdrawDispute(req.collab, req.user);
      const other = await store.getUser(collab.payerId === req.user.id ? collab.payeeId : collab.payerId);
      sendPush(other, "Dispute withdrawn", `The dispute on “${collab.title}” was withdrawn. Escrow is active again.`, { collabId: collab.id });
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  app.post(
    "/api/collabs/:id/dispute/resolve",
    auth,
    loadCollab,
    wrap(async (req, res) => {
      const outcome = req.body?.outcome;
      store.assertCanResolveDispute(req.collab, req.user, outcome);
      const payer = await store.getUser(req.collab.payerId);
      const payee = await store.getUser(req.collab.payeeId);
      let paymentMeta = {};
      if (req.collab.payment.heldCents > 0) {
        paymentMeta =
          outcome === "refund"
            ? await payments.refund({ collab: req.collab, payer })
            : await payments.release({ collab: req.collab, payee });
      }
      const collab = await store.resolveDispute(req.collab, req.user, outcome, paymentMeta);
      if (outcome === "refund") {
        sendPush(payer, "Dispute resolved — refund issued 💸", `Your ${money(collab.amountCents)} for “${collab.title}” is coming back to you.`, { collabId: collab.id });
      } else {
        sendPush(payee, "Dispute resolved — you got paid 🎉", `${money(collab.amountCents - (collab.payment.feeCents ?? 0))} released for “${collab.title}”.`, { collabId: collab.id });
      }
      res.json({ collab: await store.collabView(collab, req.user) });
    })
  );

  // ---------- admin ----------

  app.get(
    "/api/admin/stats",
    auth,
    adminOnly,
    wrap(async (_req, res) => {
      res.json(await admin.stats());
    })
  );

  app.get(
    "/api/admin/posts",
    auth,
    adminOnly,
    wrap(async (_req, res) => {
      res.json({ posts: await admin.listPosts() });
    })
  );

  app.delete(
    "/api/admin/posts/:id",
    auth,
    adminOnly,
    wrap(async (req, res) => {
      await admin.removePost(req.params.id);
      res.json({ ok: true });
    })
  );

  app.get(
    "/api/admin/transactions",
    auth,
    adminOnly,
    wrap(async (_req, res) => {
      res.json(await admin.listTransactions());
    })
  );

  app.get(
    "/api/admin/users",
    auth,
    adminOnly,
    wrap(async (_req, res) => {
      res.json({ users: await admin.listUsers() });
    })
  );

  // Admin arbitration: force-resolve any disputed collab.
  app.post(
    "/api/admin/collabs/:id/resolve",
    auth,
    adminOnly,
    wrap(async (req, res) => {
      const collab = await store.getCollab(req.params.id);
      if (!collab) throw store.httpError(404, "Collab not found.");
      if (collab.status !== "disputed") throw store.httpError(409, "Collab is not disputed.");
      const outcome = req.body?.outcome;
      if (!["refund", "release"].includes(outcome)) {
        throw store.httpError(400, "outcome must be 'refund' or 'release'.");
      }
      const payer = await store.getUser(collab.payerId);
      const payee = await store.getUser(collab.payeeId);
      let paymentMeta = {};
      if (collab.payment.heldCents > 0) {
        paymentMeta =
          outcome === "refund"
            ? await payments.refund({ collab, payer })
            : await payments.release({ collab, payee });
      }
      const resolved = await store.resolveDispute(collab, req.user, outcome, paymentMeta);
      sendPush(payer, "Dispute resolved by One Collab", outcome === "refund" ? `Your deposit for “${collab.title}” was refunded.` : `Payment for “${collab.title}” was released to ${payee.name}.`, { collabId: collab.id });
      sendPush(payee, "Dispute resolved by One Collab", outcome === "release" ? `You were paid for “${collab.title}”.` : `The deposit for “${collab.title}” was refunded to ${payer.name}.`, { collabId: collab.id });
      res.json({ collab: await store.collabView(resolved, req.user) });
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
  return {
    ...store.publicUser(user),
    balanceCents: user.balanceCents,
    role: user.role ?? "user",
    kycStatus: user.kycStatus ?? "not_started",
    kycSubmittedAt: user.kycSubmittedAt ?? null,
  };
}
