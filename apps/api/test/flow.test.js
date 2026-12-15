import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../src/app.js";
import { initSchema, closeDb, query } from "../src/db.js";

// Fast hashing + deterministic signing for tests.
process.env.BCRYPT_ROUNDS = "4";
process.env.JWT_SECRET = "test-secret";
process.env.SIGNUP_BONUS_CENTS = "50000";
delete process.env.STRIPE_SECRET_KEY; // always exercise the mock provider

const PG_PORT = 5519;
let epg;
let dataDir;
let server;
let base;

test.before(async () => {
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  dataDir = await mkdtemp(path.join(tmpdir(), "oc-pg-test-"));
  epg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "postgres",
    password: "test",
    port: PG_PORT,
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
  });
  await epg.initialise();
  await epg.start();
  await epg.createDatabase("oc_test");
  process.env.DATABASE_URL = `postgresql://postgres:test@localhost:${PG_PORT}/oc_test`;
  await initSchema();

  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  server?.close();
  await closeDb();
  await epg?.stop();
  if (dataDir) await rm(dataDir, { recursive: true, force: true }).catch(() => {});
});

async function reset() {
  await query("TRUNCATE collabs, users CASCADE");
}

async function api(path, { method = "GET", token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

test("full collab lifecycle: register, propose, accept, fund, dual check-in, payout", async () => {
  await reset();

  const promoter = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Pat Promoter", email: "pat@example.com", password: "super-secret-1" },
  });
  const artist = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Ava Artist", email: "ava@example.com", password: "super-secret-2" },
  });
  assert.equal(promoter.status, 201);
  assert.equal(artist.status, 201);
  assert.equal(promoter.body.user.balanceCents, 50000);

  // Passwords are hashed — logging in with the right password works, wrong fails.
  const goodLogin = await api("/api/auth/login", {
    method: "POST",
    body: { email: "pat@example.com", password: "super-secret-1" },
  });
  assert.equal(goodLogin.status, 200);
  const badLogin = await api("/api/auth/login", {
    method: "POST",
    body: { email: "pat@example.com", password: "wrong-password" },
  });
  assert.equal(badLogin.status, 401);

  // Tampered JWTs are rejected.
  const forged = await api("/api/users/me", { token: promoter.body.token.slice(0, -2) + "xx" });
  assert.equal(forged.status, 401);

  // Promoter proposes a $300 collab with Ava.
  const created = await api("/api/collabs", {
    method: "POST",
    token: promoter.body.token,
    body: {
      payeeEmail: "ava@example.com",
      title: "Live set at Warehouse 9",
      amountCents: 30000,
      depositCents: 30000,
      scheduledAt: "2026-12-15T21:00:00.000Z",
      location: "Warehouse 9, Detroit",
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.collab.status, "proposed");
  const id = created.body.collab.id;

  // Artist can't fund; only accept.
  const badFund = await api(`/api/collabs/${id}/fund`, { method: "POST", token: artist.body.token });
  assert.equal(badFund.status, 403);

  const accepted = await api(`/api/collabs/${id}/accept`, { method: "POST", token: artist.body.token });
  assert.equal(accepted.body.collab.status, "accepted");

  // Promoter locks the deposit in escrow.
  const funded = await api(`/api/collabs/${id}/fund`, { method: "POST", token: promoter.body.token });
  assert.equal(funded.body.collab.status, "funded");
  assert.equal(funded.body.collab.payment.heldCents, 30000);

  const promoterAfterFund = await api("/api/users/me", { token: promoter.body.token });
  assert.equal(promoterAfterFund.body.user.balanceCents, 20000);

  // Each party sees their own QR token.
  const promoterView = await api(`/api/collabs/${id}`, { token: promoter.body.token });
  const artistView = await api(`/api/collabs/${id}`, { token: artist.body.token });
  const promoterQr = promoterView.body.collab.myCheckinToken;
  const artistQr = artistView.body.collab.myCheckinToken;
  assert.ok(promoterQr && artistQr && promoterQr !== artistQr);

  // Scanning your own QR is rejected.
  const selfScan = await api(`/api/collabs/${id}/checkin`, {
    method: "POST",
    token: promoter.body.token,
    body: { token: promoterQr },
  });
  assert.equal(selfScan.status, 400);

  // Promoter scans artist's QR; one check-in isn't enough to release funds.
  const first = await api(`/api/collabs/${id}/checkin`, {
    method: "POST",
    token: promoter.body.token,
    body: { token: artistQr },
  });
  assert.equal(first.body.collab.status, "funded");
  assert.ok(first.body.collab.checkins.payer);

  // Artist scans promoter's QR; both present -> payment releases minus the 3% platform fee.
  const second = await api(`/api/collabs/${id}/checkin`, {
    method: "POST",
    token: artist.body.token,
    body: { token: promoterQr },
  });
  assert.equal(second.body.collab.status, "completed");
  assert.ok(second.body.collab.payment.releasedAt);
  assert.equal(second.body.collab.payment.heldCents, 0);
  assert.equal(second.body.collab.payment.feeCents, 900);

  const artistAfter = await api("/api/users/me", { token: artist.body.token });
  assert.equal(artistAfter.body.user.balanceCents, 50000 + 30000 - 900);
});

test("brand deal lifecycle: brand approves draft before publish, then dual verification releases escrow", async () => {
  await reset();

  const brand = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Brand Team", email: "brand@example.com", password: "super-secret-1" },
  });
  const influencer = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Ivy Influencer", email: "ivy@example.com", password: "super-secret-2" },
  });
  assert.equal(brand.status, 201);
  assert.equal(influencer.status, 201);

  const created = await api("/api/collabs", {
    method: "POST",
    token: brand.body.token,
    body: {
      payeeEmail: "ivy@example.com",
      title: "Winter launch reel package",
      amountCents: 50000,
      depositCents: 50000,
      scheduledAt: "2026-12-20T18:00:00.000Z",
      workflow: "brand_deal",
      campaignBrief: "Highlight product features + include #ad and brand tag",
      contentPlatform: "Instagram",
    },
  });
  assert.equal(created.status, 201);
  const id = created.body.collab.id;

  await api(`/api/collabs/${id}/accept`, { method: "POST", token: influencer.body.token });
  await api(`/api/collabs/${id}/fund`, { method: "POST", token: brand.body.token });

  const blockedCheckin = await api(`/api/collabs/${id}/checkin`, {
    method: "POST",
    token: brand.body.token,
    body: { token: "nope" },
  });
  assert.equal(blockedCheckin.status, 409);

  const blockedShare = await api(`/api/collabs/${id}/campaign/share`, {
    method: "POST",
    token: influencer.body.token,
    body: { deliverableUrl: "https://instagram.com/p/abc123", deliverableNotes: "Posted with #ad and tag." },
  });
  assert.equal(blockedShare.status, 409);

  const draft = await api(`/api/collabs/${id}/campaign/draft`, {
    method: "POST",
    token: influencer.body.token,
    body: { draftUrl: "/uploads/draft-preview.mp4", draftNotes: "First cut for review." },
  });
  assert.equal(draft.status, 200);
  assert.equal(draft.body.collab.campaign.draftStatus, "pending_review");

  const approvedDraft = await api(`/api/collabs/${id}/campaign/draft/review`, {
    method: "POST",
    token: brand.body.token,
    body: { approved: true },
  });
  assert.equal(approvedDraft.status, 200);
  assert.equal(approvedDraft.body.collab.campaign.draftStatus, "approved");

  const shared = await api(`/api/collabs/${id}/campaign/share`, {
    method: "POST",
    token: influencer.body.token,
    body: { deliverableUrl: "/uploads/live-post.mp4", deliverableNotes: "Posted with #ad and tag." },
  });
  assert.equal(shared.status, 200);
  assert.equal(shared.body.collab.campaign.deliverableUrl, "/uploads/live-post.mp4");
  assert.equal(shared.body.collab.campaign.approvals.payee, true);

  const verifyBrand = await api(`/api/collabs/${id}/campaign/verify`, {
    method: "POST",
    token: brand.body.token,
    body: { approved: true },
  });
  assert.equal(verifyBrand.status, 200);
  assert.equal(verifyBrand.body.collab.status, "completed");
  assert.equal(verifyBrand.body.collab.payment.heldCents, 0);
  assert.ok(verifyBrand.body.collab.payment.releasedAt);

  const influencerAfter = await api("/api/users/me", { token: influencer.body.token });
  assert.equal(influencerAfter.body.user.balanceCents, 50000 + 50000 - 1500);
});

test("request flow: collaborator proposes terms, requester accepts terms, then escrow is funded", async () => {
  await reset();

  const requester = await api("/api/auth/register", {
    method: "POST",
    body: { name: "R", email: "requester@example.com", password: "password-123" },
  });
  const collaborator = await api("/api/auth/register", {
    method: "POST",
    body: { name: "C", email: "collaborator@example.com", password: "password-123" },
  });

  const created = await api("/api/collabs", {
    method: "POST",
    token: requester.body.token,
    body: {
      payeeEmail: "collaborator@example.com",
      title: "Request sample",
      amountCents: 15000,
      depositCents: 15000,
      scheduledAt: "2026-12-15T21:00:00.000Z",
      location: "Remote",
    },
  });
  assert.equal(created.status, 201);
  const id = created.body.collab.id;

  const terms = await api(`/api/collabs/${id}/terms`, {
    method: "POST",
    token: collaborator.body.token,
    body: {
      title: "Final terms sample",
      amountCents: 20000,
      depositCents: 20000,
      scheduledAt: "2026-12-16T21:00:00.000Z",
      location: "Studio A",
    },
  });
  assert.equal(terms.status, 200);
  assert.equal(terms.body.collab.status, "terms_proposed");
  assert.equal(terms.body.collab.amountCents, 20000);

  const acceptedTerms = await api(`/api/collabs/${id}/terms/accept`, {
    method: "POST",
    token: requester.body.token,
  });
  assert.equal(acceptedTerms.status, 200);
  assert.equal(acceptedTerms.body.collab.status, "accepted");

  const funded = await api(`/api/collabs/${id}/fund`, {
    method: "POST",
    token: requester.body.token,
  });
  assert.equal(funded.status, 200);
  assert.equal(funded.body.collab.status, "funded");
  assert.equal(funded.body.collab.payment.heldCents, 20000);
});

test("cancelling a funded collab refunds the payer", async () => {
  await reset();

  const payer = await api("/api/auth/register", {
    method: "POST",
    body: { name: "P", email: "p@example.com", password: "password-123" },
  });
  const payee = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Q", email: "q@example.com", password: "password-123" },
  });

  const { body: createdBody } = await api("/api/collabs", {
    method: "POST",
    token: payer.body.token,
    body: {
      payeeEmail: "q@example.com",
      title: "Photo shoot",
      amountCents: 10000,
      scheduledAt: "2026-12-01T10:00:00.000Z",
    },
  });
  const id = createdBody.collab.id;

  await api(`/api/collabs/${id}/accept`, { method: "POST", token: payee.body.token });
  await api(`/api/collabs/${id}/fund`, { method: "POST", token: payer.body.token });

  const cancelled = await api(`/api/collabs/${id}/cancel`, { method: "POST", token: payer.body.token });
  assert.equal(cancelled.body.collab.status, "cancelled");
  assert.ok(cancelled.body.collab.payment.refundedAt);

  const payerAfter = await api("/api/users/me", { token: payer.body.token });
  assert.equal(payerAfter.body.user.balanceCents, 50000);

  // Check-in no longer possible.
  const scan = await api(`/api/collabs/${id}/checkin`, {
    method: "POST",
    token: payer.body.token,
    body: { token: "anything" },
  });
  assert.equal(scan.status, 409);
});

test("strangers cannot access someone else's collab", async () => {
  await reset();

  const a = await api("/api/auth/register", {
    method: "POST",
    body: { name: "A", email: "a@x.com", password: "password-123" },
  });
  await api("/api/auth/register", {
    method: "POST",
    body: { name: "B", email: "b@x.com", password: "password-123" },
  });
  const outsider = await api("/api/auth/register", {
    method: "POST",
    body: { name: "C", email: "c@x.com", password: "password-123" },
  });

  const { body } = await api("/api/collabs", {
    method: "POST",
    token: a.body.token,
    body: { payeeEmail: "b@x.com", title: "Gig", amountCents: 5000, scheduledAt: "2026-12-01T10:00:00.000Z" },
  });

  const peek = await api(`/api/collabs/${body.collab.id}`, { token: outsider.body.token });
  assert.equal(peek.status, 403);

  const noAuth = await api(`/api/collabs/${body.collab.id}`);
  assert.equal(noAuth.status, 401);
});

test("social: profiles, posts, follows, and messaging", async () => {
  await reset();

  const ava = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Ava Artist", email: "ava@social.com", password: "password-123" },
  });
  const pat = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Pat Promoter", email: "pat@social.com", password: "password-123" },
  });

  // Update bio + avatar (1x1 PNG).
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const updated = await api("/api/users/me", {
    method: "PATCH",
    token: ava.body.token,
    body: { bio: "Vocalist. Booked via OC.", handle: "ava.vocals", accountType: "influencer", avatarBase64: png },
  });
  assert.equal(updated.body.user.bio, "Vocalist. Booked via OC.");
  assert.equal(updated.body.user.handle, "ava.vocals");
  assert.equal(updated.body.user.accountType, "influencer");
  assert.ok(updated.body.user.avatarUrl.startsWith("/uploads/"));

  const patAsBrand = await api("/api/users/me", {
    method: "PATCH",
    token: pat.body.token,
    body: { accountType: "brand" },
  });
  assert.equal(patAsBrand.status, 200);
  assert.equal(patAsBrand.body.user.accountType, "brand");

  const takenHandle = await api("/api/users/me", {
    method: "PATCH",
    token: pat.body.token,
    body: { handle: "ava.vocals" },
  });
  assert.equal(takenHandle.status, 409);

  // Post a photo.
  const post = await api("/api/posts", {
    method: "POST",
    token: ava.body.token,
    body: { imageBase64: png, caption: "Studio night 🎙" },
  });
  assert.equal(post.status, 201);
  assert.equal(post.body.post.caption, "Studio night 🎙");

  const videoPost = await api("/api/posts", {
    method: "POST",
    token: ava.body.token,
    body: { imageBase64: png.replace("image/png", "video/mp4"), caption: "Practice clip" },
  });
  assert.equal(videoPost.status, 201);
  assert.equal(videoPost.body.post.mediaType, "video");
  await api(`/api/posts/${videoPost.body.post.id}`, { method: "DELETE", token: ava.body.token });

  // Pat sees it in the feed and follows Ava.
  const feed = await api("/api/feed", { token: pat.body.token });
  assert.equal(feed.body.posts.length, 1);
  assert.equal(feed.body.posts[0].user.name, "Ava Artist");
  assert.equal(feed.body.posts[0].isFollowing, false);

  const followed = await api(`/api/profiles/${ava.body.user.id}/follow`, {
    method: "POST",
    token: pat.body.token,
  });
  assert.equal(followed.body.isFollowing, true);
  assert.equal(followed.body.followers, 1);
  assert.equal(followed.body.postCount, 1);

  // Search finds Ava.
  const search = await api("/api/users/search?q=ava", { token: pat.body.token });
  assert.equal(search.body.users.length, 1);
  const searchInfluencers = await api("/api/users/search?q=ava&type=influencer", { token: pat.body.token });
  assert.equal(searchInfluencers.body.users.length, 1);
  const searchBrands = await api("/api/users/search?q=ava&type=brand", { token: pat.body.token });
  assert.equal(searchBrands.body.users.length, 0);
  const gifs = await api("/api/gifs/search?q=happy", { token: pat.body.token });
  assert.equal(gifs.status, 200);
  assert.ok(Array.isArray(gifs.body.gifs));
  assert.ok(gifs.body.gifs.length > 0);

  // DM thread both ways.
  await api(`/api/messages/${ava.body.user.id}`, {
    method: "POST",
    token: pat.body.token,
    body: { body: "Love your work — free Friday?" },
  });
  await api(`/api/messages/${pat.body.user.id}`, {
    method: "POST",
    token: ava.body.token,
    body: { body: "Yes! Send the collab." },
  });
  await api(`/api/messages/${ava.body.user.id}`, {
    method: "POST",
    token: pat.body.token,
    body: {
      mediaBase64: "data:image/gif;base64,R0lGODdhAQABAIAAAP///////ywAAAAAAQABAAACAkQBADs=",
    },
  });

  const threadView = await api(`/api/messages/${pat.body.user.id}`, { token: ava.body.token });
  assert.equal(threadView.body.messages.length, 3);
  assert.equal(threadView.body.messages[0].mine, false);
  assert.equal(threadView.body.messages[1].mine, true);
  assert.equal(threadView.body.messages[2].media.type, "gif");

  const convos = await api("/api/messages", { token: pat.body.token });
  assert.equal(convos.body.conversations.length, 1);
  assert.equal(convos.body.conversations[0].user.name, "Ava Artist");
  assert.equal(convos.body.conversations[0].lastMessage.body, "");
  assert.equal(convos.body.conversations[0].lastMessage.media.type, "gif");
  assert.equal(convos.body.conversations[0].unreadCount, 0);

  // A new incoming message becomes unread until the thread is opened.
  await api(`/api/messages/${pat.body.user.id}`, {
    method: "POST",
    token: ava.body.token,
    body: { body: "Ping?" },
  });
  const convosUnread = await api("/api/messages", { token: pat.body.token });
  assert.equal(convosUnread.body.conversations[0].unreadCount, 1);
  await api(`/api/messages/${ava.body.user.id}`, { token: pat.body.token });
  const convosAfterRead = await api("/api/messages", { token: pat.body.token });
  assert.equal(convosAfterRead.body.conversations[0].unreadCount, 0);

  const startedCall = await api("/api/calls/start", {
    method: "POST",
    token: pat.body.token,
    body: { peerId: ava.body.user.id, type: "voice" },
  });
  assert.equal(startedCall.status, 201);
  assert.equal(startedCall.body.call.status, "ringing");
  assert.equal(startedCall.body.call.type, "voice");
  assert.ok(startedCall.body.call.joinUrl.startsWith("https://"));

  const joinedCall = await api(`/api/calls/${startedCall.body.call.id}/join`, {
    method: "POST",
    token: ava.body.token,
  });
  assert.equal(joinedCall.status, 200);
  assert.equal(joinedCall.body.call.status, "joined");

  const endedCall = await api(`/api/calls/${startedCall.body.call.id}/end`, {
    method: "POST",
    token: pat.body.token,
    body: { status: "ended" },
  });
  assert.equal(endedCall.status, 200);
  assert.equal(endedCall.body.call.status, "ended");

  // Reactions: heart it, switch to like, toggle off.
  const postId = post.body.post.id;
  const heart = await api(`/api/posts/${postId}/react`, {
    method: "POST",
    token: pat.body.token,
    body: { kind: "heart" },
  });
  assert.equal(heart.body.reactions.heart, 1);
  assert.equal(heart.body.myReaction, "heart");

  const switched = await api(`/api/posts/${postId}/react`, {
    method: "POST",
    token: pat.body.token,
    body: { kind: "like" },
  });
  assert.equal(switched.body.reactions.heart, 0);
  assert.equal(switched.body.reactions.like, 1);
  assert.equal(switched.body.myReaction, "like");

  const toggledOff = await api(`/api/posts/${postId}/react`, {
    method: "POST",
    token: pat.body.token,
    body: { kind: "like" },
  });
  assert.equal(toggledOff.body.reactions.like, 0);
  assert.equal(toggledOff.body.myReaction, null);

  const badKind = await api(`/api/posts/${postId}/react`, {
    method: "POST",
    token: pat.body.token,
    body: { kind: "angry" },
  });
  assert.equal(badKind.status, 400);

  // Comments.
  const comment = await api(`/api/posts/${postId}/comments`, {
    method: "POST",
    token: pat.body.token,
    body: { body: "This set was unreal 🔥" },
  });
  assert.equal(comment.status, 201);
  const commentsList = await api(`/api/posts/${postId}/comments`, { token: ava.body.token });
  assert.equal(commentsList.body.comments.length, 1);
  assert.equal(commentsList.body.comments[0].user.name, "Pat Promoter");
  assert.equal(commentsList.body.comments[0].mine, false);

  const feedWithCounts = await api("/api/feed", { token: pat.body.token });
  assert.equal(feedWithCounts.body.posts[0].commentCount, 1);

  // Follow-only feed: pat follows ava -> sees her post; ava follows nobody -> sees only her own.
  await api(`/api/profiles/${ava.body.user.id}/follow`, { method: "POST", token: pat.body.token });
  const followingFeed = await api("/api/feed?scope=following", { token: pat.body.token });
  assert.equal(followingFeed.body.posts.length, 1);
  await api(`/api/profiles/${ava.body.user.id}/unfollow`, { method: "POST", token: pat.body.token });
  const emptyFollowing = await api("/api/feed?scope=following", { token: pat.body.token });
  assert.equal(emptyFollowing.body.posts.length, 0);

  // Unfollow works.
  const unfollowed = await api(`/api/profiles/${ava.body.user.id}/unfollow`, {
    method: "POST",
    token: pat.body.token,
  });
  assert.equal(unfollowed.body.isFollowing, false);
});

test("dispute flow: open, withdraw, re-open, counterparty resolves with refund", async () => {
  await reset();

  const payer = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Paula Payer", email: "paula@x.com", password: "password-123" },
  });
  const payee = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Danny DJ", email: "danny@x.com", password: "password-123" },
  });

  const { body: created } = await api("/api/collabs", {
    method: "POST",
    token: payer.body.token,
    body: { payeeEmail: "danny@x.com", title: "Rooftop set", amountCents: 20000, scheduledAt: "2026-12-20T20:00:00.000Z" },
  });
  const id = created.collab.id;
  await api(`/api/collabs/${id}/accept`, { method: "POST", token: payee.body.token });
  await api(`/api/collabs/${id}/fund`, { method: "POST", token: payer.body.token });

  const opened = await api(`/api/collabs/${id}/dispute`, {
    method: "POST",
    token: payer.body.token,
    body: { reason: "DJ never showed up to the venue." },
  });
  assert.equal(opened.body.collab.status, "disputed");
  assert.equal(opened.body.collab.dispute.reason, "DJ never showed up to the venue.");

  // Check-in is frozen while disputed.
  const scan = await api(`/api/collabs/${id}/checkin`, {
    method: "POST",
    token: payer.body.token,
    body: { token: "anything" },
  });
  assert.equal(scan.status, 409);

  // Opener can't resolve their own dispute; the other party must.
  const selfResolve = await api(`/api/collabs/${id}/dispute/resolve`, {
    method: "POST",
    token: payer.body.token,
    body: { outcome: "refund" },
  });
  assert.equal(selfResolve.status, 403);

  // Opener can withdraw (escrow unfreezes)...
  const withdrawn = await api(`/api/collabs/${id}/dispute/withdraw`, { method: "POST", token: payer.body.token });
  assert.equal(withdrawn.body.collab.status, "funded");
  assert.equal(withdrawn.body.collab.dispute, null);

  // ...and re-open; only the opener may withdraw.
  await api(`/api/collabs/${id}/dispute`, {
    method: "POST",
    token: payer.body.token,
    body: { reason: "Still a no-show." },
  });
  const wrongWithdraw = await api(`/api/collabs/${id}/dispute/withdraw`, { method: "POST", token: payee.body.token });
  assert.equal(wrongWithdraw.status, 403);

  // Payee concedes: refund the payer.
  const resolved = await api(`/api/collabs/${id}/dispute/resolve`, {
    method: "POST",
    token: payee.body.token,
    body: { outcome: "refund" },
  });
  assert.equal(resolved.body.collab.status, "cancelled");
  assert.equal(resolved.body.collab.dispute.resolution, "refund");
  assert.ok(resolved.body.collab.payment.refundedAt);

  const payerAfter = await api("/api/users/me", { token: payer.body.token });
  assert.equal(payerAfter.body.user.balanceCents, 50000);
});

test("dispute resolved with release pays the collaborator", async () => {
  await reset();

  const payer = await api("/api/auth/register", {
    method: "POST",
    body: { name: "P", email: "p2@x.com", password: "password-123" },
  });
  const payee = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Q", email: "q2@x.com", password: "password-123" },
  });

  const { body: created } = await api("/api/collabs", {
    method: "POST",
    token: payer.body.token,
    body: { payeeEmail: "q2@x.com", title: "Shoot", amountCents: 10000, scheduledAt: "2026-12-05T10:00:00.000Z" },
  });
  const id = created.collab.id;
  await api(`/api/collabs/${id}/accept`, { method: "POST", token: payee.body.token });
  await api(`/api/collabs/${id}/fund`, { method: "POST", token: payer.body.token });

  // Payee reports a problem (client no-show); payer concedes and releases payment.
  await api(`/api/collabs/${id}/dispute`, {
    method: "POST",
    token: payee.body.token,
    body: { reason: "Client never arrived; I held the slot." },
  });
  const resolved = await api(`/api/collabs/${id}/dispute/resolve`, {
    method: "POST",
    token: payer.body.token,
    body: { outcome: "release" },
  });
  assert.equal(resolved.body.collab.status, "completed");
  assert.ok(resolved.body.collab.payment.releasedAt);

  const payeeAfter = await api("/api/users/me", { token: payee.body.token });
  assert.equal(payeeAfter.body.user.balanceCents, 50000 + 10000 - 300); // minus 3% fee
});

test("events: host sells presale tickets, buyer gets QR, host scans at the door", async () => {
  await reset();

  const host = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Hank Host", email: "hank@x.com", password: "password-123" },
  });
  const fan = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Fiona Fan", email: "fiona@x.com", password: "password-123" },
  });

  // $25 presale, $30 at the gate, capacity 2.
  const created = await api("/api/events", {
    method: "POST",
    token: host.body.token,
    body: {
      title: "Warehouse 9: NYE Party",
      description: "Doors at 9.",
      startsAt: "2026-12-31T21:00:00.000Z",
      location: "Warehouse 9, Detroit",
      priceCents: 2500,
      gatePriceCents: 3000,
      capacity: 2,
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.event.priceCents, 2500);
  assert.equal(created.body.event.gatePriceCents, 3000);
  const eventId = created.body.event.id;

  // Event shows up in the events list for others.
  const list = await api("/api/events", { token: fan.body.token });
  assert.equal(list.body.events.length, 1);
  assert.equal(list.body.events[0].isHost, false);

  // Fan buys a ticket from their wallet: $25 out, host gets $25 minus 3% fee.
  const bought = await api(`/api/events/${eventId}/tickets`, { method: "POST", token: fan.body.token });
  assert.equal(bought.status, 201);
  assert.equal(bought.body.paid, true);
  assert.equal(bought.body.ticket.status, "paid");
  assert.ok(bought.body.ticket.qrToken);
  assert.equal(bought.body.event.sold, 1);

  const fanAfter = await api("/api/users/me", { token: fan.body.token });
  assert.equal(fanAfter.body.user.balanceCents, 50000 - 2500);
  const hostAfter = await api("/api/users/me", { token: host.body.token });
  assert.equal(hostAfter.body.user.balanceCents, 50000 + 2500 - 75);

  // Can't buy twice; host can't buy their own.
  const dupe = await api(`/api/events/${eventId}/tickets`, { method: "POST", token: fan.body.token });
  assert.equal(dupe.status, 409);
  const own = await api(`/api/events/${eventId}/tickets`, { method: "POST", token: host.body.token });
  assert.equal(own.status, 400);

  // Only the host can scan tickets at the door.
  const qr = bought.body.ticket.qrToken;
  const notHost = await api(`/api/events/${eventId}/redeem`, {
    method: "POST",
    token: fan.body.token,
    body: { token: qr },
  });
  assert.equal(notHost.status, 403);

  const redeemed = await api(`/api/events/${eventId}/redeem`, {
    method: "POST",
    token: host.body.token,
    body: { token: qr },
  });
  assert.equal(redeemed.status, 200);
  assert.equal(redeemed.body.attendee.name, "Fiona Fan");
  assert.equal(redeemed.body.ticket.status, "redeemed");

  // Double scan is rejected (stops ticket sharing).
  const rescan = await api(`/api/events/${eventId}/redeem`, {
    method: "POST",
    token: host.body.token,
    body: { token: qr },
  });
  assert.equal(rescan.status, 409);

  // Capacity enforced: one more buyer fills it, the next is turned away.
  const fan2 = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Gus", email: "gus@x.com", password: "password-123" },
  });
  await api(`/api/events/${eventId}/tickets`, { method: "POST", token: fan2.body.token });
  const fan3 = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Ivy", email: "ivy@x.com", password: "password-123" },
  });
  const soldOut = await api(`/api/events/${eventId}/tickets`, { method: "POST", token: fan3.body.token });
  assert.equal(soldOut.status, 409);

  // Buyer sees the ticket in their tickets list.
  const myTickets = await api("/api/tickets", { token: fan.body.token });
  assert.equal(myTickets.body.tickets.length, 1);
  assert.equal(myTickets.body.tickets[0].event.title, "Warehouse 9: NYE Party");
});

test("admin: stats, moderation, transactions, and dispute arbitration", async () => {
  await reset();
  process.env.ADMIN_EMAILS = "boss@oc.com";

  const boss = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Boss", email: "boss@oc.com", password: "password-123" },
  });
  assert.equal(boss.body.user.role, "admin");

  const a = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Alice", email: "alice@oc.com", password: "password-123" },
  });
  assert.equal(a.body.user.role, "user");

  // Non-admin is locked out.
  const denied = await api("/api/admin/stats", { token: a.body.token });
  assert.equal(denied.status, 403);

  // Alice posts something; admin sees it and can remove it.
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  await api("/api/posts", { method: "POST", token: a.body.token, body: { imageBase64: png, caption: "spam" } });

  const posts = await api("/api/admin/posts", { token: boss.body.token });
  assert.equal(posts.body.posts.length, 1);
  const removed = await api(`/api/admin/posts/${posts.body.posts[0].id}`, {
    method: "DELETE",
    token: boss.body.token,
  });
  assert.equal(removed.status, 200);
  const feedAfter = await api("/api/feed", { token: a.body.token });
  assert.equal(feedAfter.body.posts.length, 0);

  // A disputed collab shows in transactions; admin force-resolves it.
  const b = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Bob", email: "bob@oc.com", password: "password-123" },
  });
  const { body: created } = await api("/api/collabs", {
    method: "POST",
    token: a.body.token,
    body: { payeeEmail: "bob@oc.com", title: "Gig", amountCents: 10000, scheduledAt: "2026-12-30T10:00:00.000Z" },
  });
  const id = created.collab.id;
  await api(`/api/collabs/${id}/accept`, { method: "POST", token: b.body.token });
  await api(`/api/collabs/${id}/fund`, { method: "POST", token: a.body.token });
  await api(`/api/collabs/${id}/dispute`, {
    method: "POST",
    token: a.body.token,
    body: { reason: "No show." },
  });

  const tx = await api("/api/admin/transactions", { token: boss.body.token });
  assert.equal(tx.body.collabs.length, 1);
  assert.equal(tx.body.collabs[0].status, "disputed");
  assert.equal(tx.body.collabs[0].disputeReason, "No show.");

  const stats = await api("/api/admin/stats", { token: boss.body.token });
  assert.equal(stats.body.collabs.disputed, 1);
  assert.equal(stats.body.escrowHeldCents, 10000);

  // Admin arbitrates: refund the payer (bypasses the opener restriction).
  const resolved = await api(`/api/admin/collabs/${id}/resolve`, {
    method: "POST",
    token: boss.body.token,
    body: { outcome: "refund" },
  });
  assert.equal(resolved.body.collab.status, "cancelled");

  const alice = await api("/api/users/me", { token: a.body.token });
  assert.equal(alice.body.user.balanceCents, 50000);

  const users = await api("/api/admin/users", { token: boss.body.token });
  assert.equal(users.body.users.length, 3);

  delete process.env.ADMIN_EMAILS;
});

test("stories: post with stickers and music, grouped feed, owner delete", async () => {
  await reset();

  const a = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Story Sam", email: "sam@x.com", password: "password-123" },
  });
  const b = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Viewer Vic", email: "vic@x.com", password: "password-123" },
  });

  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const created = await api("/api/stories", {
    method: "POST",
    token: a.body.token,
    body: {
      mediaBase64: png,
      caption: "Backstage 🔥",
      stickers: [{ emoji: "🔥", x: 0.2, y: 0.3 }, { emoji: "🎤", x: 0.8, y: 0.7 }],
      track: {
        id: "123",
        title: "Levels",
        artist: "Avicii",
        artworkUrl: "https://example.com/art.jpg",
        previewUrl: "https://audio.example.com/preview.m4a",
      },
      musicStyle: "pill",
      textLayers: [
        { text: "Tour starts tonight", style: "neon", x: 0.2, y: 0.3, scale: 2, rotate: -15 },
        { text: "Link in bio", style: "bar", x: 0.5, y: 0.8, scale: 99, rotate: 999 },
      ],
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.story.mediaType, "image");
  assert.equal(created.body.story.stickers.length, 2);
  assert.equal(created.body.story.music, "Levels · Avicii");
  assert.equal(created.body.story.track.previewUrl, "https://audio.example.com/preview.m4a");
  assert.equal(created.body.story.musicStyle, "pill");
  assert.equal(created.body.story.textLayers.length, 2);
  assert.equal(created.body.story.textLayers[0].style, "neon");
  assert.equal(created.body.story.textLayers[0].scale, 2);
  assert.equal(created.body.story.textLayers[0].rotate, -15);
  // Out-of-range transforms are clamped.
  assert.equal(created.body.story.textLayers[1].scale, 4);
  assert.equal(created.body.story.textLayers[1].rotate, 180);

  // Unknown styles fall back safely.
  const fallback = await api("/api/stories", {
    method: "POST",
    token: a.body.token,
    body: { mediaBase64: png, musicStyle: "banner", textLayers: [{ text: "hi", style: "comic-sans" }] },
  });
  assert.equal(fallback.body.story.musicStyle, "card");
  assert.equal(fallback.body.story.textLayers[0].style, "classic");
  await api(`/api/stories/${fallback.body.story.id}`, { method: "DELETE", token: a.body.token });

  // Posts carry the same creative overlays.
  const overlayPost = await api("/api/posts", {
    method: "POST",
    token: a.body.token,
    body: {
      imageBase64: png,
      caption: "flyer",
      stickers: [{ emoji: "🔥", x: 0.1, y: 0.1 }],
      textLayers: [{ text: "SOLD OUT", style: "accent", x: 0.3, y: 0.5, scale: 1.5, rotate: 10 }],
    },
  });
  assert.equal(overlayPost.status, 201);
  assert.equal(overlayPost.body.post.overlays.stickers.length, 1);
  assert.equal(overlayPost.body.post.overlays.texts[0].text, "SOLD OUT");
  const feedCheck = await api("/api/feed", { token: b.body.token });
  const found = feedCheck.body.posts.find((p) => p.caption === "flyer");
  assert.equal(found.overlays.texts[0].rotate, 10);
  await api(`/api/posts/${overlayPost.body.post.id}`, { method: "DELETE", token: a.body.token });

  // Insecure preview URLs are stripped.
  const badTrack = await api("/api/stories", {
    method: "POST",
    token: b.body.token,
    body: { mediaBase64: png, track: { title: "X", previewUrl: "http://evil.com/x.mp3" } },
  });
  assert.equal(badTrack.body.story.track, null);
  await api(`/api/stories/${badTrack.body.story.id}`, { method: "DELETE", token: b.body.token });

  // Public: another user sees the story group.
  const feed = await api("/api/stories", { token: b.body.token });
  assert.equal(feed.body.groups.length, 1);
  assert.equal(feed.body.groups[0].user.name, "Story Sam");
  assert.equal(feed.body.groups[0].stories.length, 1);
  assert.equal(feed.body.groups[0].stories[0].mine, false);

  // Profile stories endpoint works.
  const forUser = await api(`/api/stories/user/${a.body.user.id}`, { token: b.body.token });
  assert.equal(forUser.body.stories.length, 1);

  // Views: Vic watches it (twice — only counts once); owner sees who.
  const storyId = created.body.story.id;
  await api(`/api/stories/${storyId}/view`, { method: "POST", token: b.body.token });
  await api(`/api/stories/${storyId}/view`, { method: "POST", token: b.body.token });

  const feedWithViews = await api("/api/stories", { token: a.body.token });
  assert.equal(feedWithViews.body.groups[0].stories[0].viewCount, 1);

  const viewers = await api(`/api/stories/${storyId}/views`, { token: a.body.token });
  assert.equal(viewers.body.viewers.length, 1);
  assert.equal(viewers.body.viewers[0].user.name, "Viewer Vic");

  // Only the owner can see the viewer list.
  const peek = await api(`/api/stories/${storyId}/views`, { token: b.body.token });
  assert.equal(peek.status, 403);

  // Reply to story -> lands in DMs with story context.
  const reply = await api(`/api/stories/${storyId}/reply`, {
    method: "POST",
    token: b.body.token,
    body: { body: "This is fire 🔥" },
  });
  assert.equal(reply.status, 201);
  assert.equal(reply.body.message.story.id, storyId);

  const dm = await api(`/api/messages/${b.body.user.id}`, { token: a.body.token });
  assert.equal(dm.body.messages.length, 1);
  assert.equal(dm.body.messages[0].body, "This is fire 🔥");
  assert.ok(dm.body.messages[0].story.mediaUrl);

  // Replying to your own story is rejected.
  const selfReply = await api(`/api/stories/${storyId}/reply`, {
    method: "POST",
    token: a.body.token,
    body: { body: "hi me" },
  });
  assert.equal(selfReply.status, 400);

  // Only the owner can delete.
  const stranger = await api(`/api/stories/${storyId}`, { method: "DELETE", token: b.body.token });
  assert.equal(stranger.status, 404);
  const deleted = await api(`/api/stories/${storyId}`, { method: "DELETE", token: a.body.token });
  assert.equal(deleted.status, 200);
  const after = await api("/api/stories", { token: b.body.token });
  assert.equal(after.body.groups.length, 0);
});

test("wallet: add and withdraw funds with transaction history", async () => {
  await reset();

  const u = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Wallet User", email: "wallet@x.com", password: "password-123" },
  });
  const token = u.body.token;

  const add = await api("/api/wallet/add", {
    method: "POST",
    token,
    body: { amountCents: 1250 },
  });
  assert.equal(add.status, 200);
  assert.equal(add.body.user.balanceCents, 51250);

  const withdraw = await api("/api/wallet/withdraw", {
    method: "POST",
    token,
    body: { amountCents: 250 },
  });
  assert.equal(withdraw.status, 200);
  assert.equal(withdraw.body.user.balanceCents, 51000);

  const list = await api("/api/wallet/transactions", { token });
  assert.equal(list.status, 200);
  assert.equal(list.body.transactions.length, 2);
  assert.equal(list.body.transactions[0].type, "withdraw");
  assert.equal(list.body.transactions[0].amountCents, 250);
  assert.equal(list.body.transactions[1].type, "add");
  assert.equal(list.body.transactions[1].amountCents, 1250);

  const tooMuch = await api("/api/wallet/withdraw", {
    method: "POST",
    token,
    body: { amountCents: 99999999 },
  });
  assert.equal(tooMuch.status, 402);
});

test("passwords are stored as bcrypt hashes, never plain text", async () => {
  await reset();

  await api("/api/auth/register", {
    method: "POST",
    body: { name: "Hash Check", email: "hash@x.com", password: "my-plain-password" },
  });
  const { rows } = await query(`SELECT password_hash FROM users WHERE email = 'hash@x.com'`);
  assert.ok(rows[0].password_hash.startsWith("$2"));
  assert.ok(!rows[0].password_hash.includes("my-plain-password"));

  // Short passwords are rejected.
  const short = await api("/api/auth/register", {
    method: "POST",
    body: { name: "S", email: "s@x.com", password: "short" },
  });
  assert.equal(short.status, 400);
});

test("users can reset password from settings with current password", async () => {
  await reset();

  const reg = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Reset User", email: "reset@x.com", password: "password-123" },
  });
  const token = reg.body.token;

  const wrongCurrent = await api("/api/users/me/password", {
    method: "POST",
    token,
    body: { currentPassword: "wrong-password", newPassword: "new-password-123" },
  });
  assert.equal(wrongCurrent.status, 401);

  const changed = await api("/api/users/me/password", {
    method: "POST",
    token,
    body: { currentPassword: "password-123", newPassword: "new-password-123" },
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.ok, true);

  const oldLogin = await api("/api/auth/login", {
    method: "POST",
    body: { email: "reset@x.com", password: "password-123" },
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await api("/api/auth/login", {
    method: "POST",
    body: { email: "reset@x.com", password: "new-password-123" },
  });
  assert.equal(newLogin.status, 200);
});
