import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { disablePersistence, reset } from "../src/store.js";

disablePersistence();

let server;
let base;

test.before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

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
  reset();

  const promoter = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Pat Promoter", email: "pat@example.com", password: "secret1" },
  });
  const artist = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Ava Artist", email: "ava@example.com", password: "secret2" },
  });
  assert.equal(promoter.status, 201);
  assert.equal(artist.status, 201);
  assert.equal(promoter.body.user.balanceCents, 50000);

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
  reset();

  const payer = await api("/api/auth/register", {
    method: "POST",
    body: { name: "P", email: "p@example.com", password: "x" },
  });
  const payee = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Q", email: "q@example.com", password: "x" },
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
  reset();

  const a = await api("/api/auth/register", { method: "POST", body: { name: "A", email: "a@x.com", password: "x" } });
  await api("/api/auth/register", { method: "POST", body: { name: "B", email: "b@x.com", password: "x" } });
  const outsider = await api("/api/auth/register", { method: "POST", body: { name: "C", email: "c@x.com", password: "x" } });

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
