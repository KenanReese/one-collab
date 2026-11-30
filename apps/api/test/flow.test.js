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
    body: { bio: "Vocalist. Booked via OC.", avatarBase64: png },
  });
  assert.equal(updated.body.user.bio, "Vocalist. Booked via OC.");
  assert.ok(updated.body.user.avatarUrl.startsWith("/uploads/"));

  // Post a photo.
  const post = await api("/api/posts", {
    method: "POST",
    token: ava.body.token,
    body: { imageBase64: png, caption: "Studio night 🎙" },
  });
  assert.equal(post.status, 201);
  assert.equal(post.body.post.caption, "Studio night 🎙");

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

  const threadView = await api(`/api/messages/${pat.body.user.id}`, { token: ava.body.token });
  assert.equal(threadView.body.messages.length, 2);
  assert.equal(threadView.body.messages[0].mine, false);
  assert.equal(threadView.body.messages[1].mine, true);

  const convos = await api("/api/messages", { token: pat.body.token });
  assert.equal(convos.body.conversations.length, 1);
  assert.equal(convos.body.conversations[0].user.name, "Ava Artist");
  assert.equal(convos.body.conversations[0].lastMessage.body, "Yes! Send the collab.");

  // Unfollow works.
  const unfollowed = await api(`/api/profiles/${ava.body.user.id}/unfollow`, {
    method: "POST",
    token: pat.body.token,
  });
  assert.equal(unfollowed.body.isFollowing, false);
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
