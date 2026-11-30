import { randomUUID, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

/**
 * In-memory store with JSON file persistence (good enough for the MVP;
 * swap for Postgres/Prisma before production).
 */
const db = {
  users: new Map(), // id -> user
  tokens: new Map(), // token -> userId
  collabs: new Map(), // id -> collab
};

let persistEnabled = true;

export function disablePersistence() {
  persistEnabled = false;
}

export function load() {
  if (!persistEnabled || !existsSync(DB_FILE)) return;
  try {
    const raw = JSON.parse(readFileSync(DB_FILE, "utf8"));
    db.users = new Map(raw.users ?? []);
    db.tokens = new Map(raw.tokens ?? []);
    db.collabs = new Map(raw.collabs ?? []);
  } catch {
    // Corrupt/missing data file: start fresh.
  }
}

export function save() {
  if (!persistEnabled) return;
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(
    DB_FILE,
    JSON.stringify(
      {
        users: [...db.users],
        tokens: [...db.tokens],
        collabs: [...db.collabs],
      },
      null,
      2
    )
  );
}

export function reset() {
  db.users.clear();
  db.tokens.clear();
  db.collabs.clear();
}

// ---------- users ----------

export function createUser({ name, email, password, handle }) {
  const normalized = email.trim().toLowerCase();
  if (findUserByEmail(normalized)) {
    throw httpError(409, "An account with that email already exists.");
  }
  const user = {
    id: randomUUID(),
    name: name.trim(),
    handle: (handle ?? normalized.split("@")[0]).trim().toLowerCase(),
    email: normalized,
    // NOTE: plain-text for MVP demo only — hash with bcrypt before production.
    password,
    balanceCents: 50000, // every demo account starts with $500 in their OC wallet
    stripeAccountId: null,
    createdAt: new Date().toISOString(),
  };
  db.users.set(user.id, user);
  save();
  return user;
}

export function findUserByEmail(email) {
  const normalized = email.trim().toLowerCase();
  return [...db.users.values()].find((u) => u.email === normalized) ?? null;
}

export function getUser(id) {
  return db.users.get(id) ?? null;
}

export function issueToken(userId) {
  const token = randomBytes(24).toString("hex");
  db.tokens.set(token, userId);
  save();
  return token;
}

export function userForToken(token) {
  const id = db.tokens.get(token);
  return id ? getUser(id) : null;
}

export function publicUser(user) {
  if (!user) return null;
  const { id, name, handle, email, createdAt } = user;
  return { id, name, handle, email, createdAt };
}

// ---------- collabs ----------

export function createCollab({ payer, payeeEmail, title, description, amountCents, depositCents, scheduledAt, location }) {
  const payee = findUserByEmail(payeeEmail);
  if (!payee) throw httpError(404, "No One Collab user found with that email. Ask them to sign up first.");
  if (payee.id === payer.id) throw httpError(400, "You can't start a collab with yourself.");
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw httpError(400, "Amount must be a positive number of cents.");
  if (!Number.isInteger(depositCents) || depositCents <= 0 || depositCents > amountCents) {
    throw httpError(400, "Deposit must be positive and no more than the total amount.");
  }

  const collab = {
    id: randomUUID(),
    title: title.trim(),
    description: (description ?? "").trim(),
    payerId: payer.id,
    payeeId: payee.id,
    amountCents,
    depositCents,
    scheduledAt,
    location: (location ?? "").trim(),
    status: "proposed", // proposed -> accepted -> funded -> completed | cancelled
    checkins: { payer: null, payee: null },
    checkinTokens: {
      payer: randomBytes(12).toString("hex"),
      payee: randomBytes(12).toString("hex"),
    },
    payment: {
      provider: null,
      heldCents: 0,
      releasedAt: null,
      refundedAt: null,
      paymentIntentId: null,
      transferId: null,
      refundId: null,
      feeCents: 0,
    },
    createdAt: new Date().toISOString(),
    history: [event("created", payer.id, "Collab proposed")],
  };
  db.collabs.set(collab.id, collab);
  save();
  return collab;
}

export function getCollab(id) {
  return db.collabs.get(id) ?? null;
}

export function collabsForUser(userId) {
  return [...db.collabs.values()]
    .filter((c) => c.payerId === userId || c.payeeId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function acceptCollab(collab, user) {
  if (user.id !== collab.payeeId) throw httpError(403, "Only the receiving collaborator can accept.");
  if (collab.status !== "proposed") throw httpError(409, `Collab can't be accepted while ${collab.status}.`);
  collab.status = "accepted";
  collab.history.push(event("accepted", user.id, "Collab accepted"));
  save();
  return collab;
}

export function assertCanFund(collab, user) {
  if (user.id !== collab.payerId) throw httpError(403, "Only the booking party can lock the deposit.");
  if (collab.status !== "accepted") {
    throw httpError(409, `Deposit can only be locked after acceptance (currently ${collab.status}).`);
  }
}

export function markFunded(collab, user, paymentMeta = {}) {
  if (collab.status === "funded") return collab;
  collab.payment = { ...collab.payment, ...paymentMeta, heldCents: collab.amountCents };
  collab.status = "funded";
  collab.history.push(event("funded", user.id, `Locked $${(collab.amountCents / 100).toFixed(2)} in escrow`));
  save();
  return collab;
}

/**
 * A participant checks in by scanning the OTHER participant's QR code.
 * Money movement happens in the payments layer once both are present.
 */
export function recordCheckIn(collab, user, scannedToken) {
  if (collab.status !== "funded") {
    throw httpError(409, `Check-in is only available once the deposit is locked (currently ${collab.status}).`);
  }
  const role = roleOf(collab, user);
  if (!role) throw httpError(403, "You are not part of this collab.");
  const otherRole = role === "payer" ? "payee" : "payer";
  if (scannedToken !== collab.checkinTokens[otherRole]) {
    throw httpError(400, "That QR code doesn't match the other collaborator for this collab.");
  }
  if (!collab.checkins[role]) {
    collab.checkins[role] = new Date().toISOString();
    collab.history.push(event("checkin", user.id, `${role === "payer" ? "Booking party" : "Collaborator"} checked in`));
    save();
  }
  return { collab, bothPresent: Boolean(collab.checkins.payer && collab.checkins.payee) };
}

export function markReleased(collab, { transferId = null, feeCents = 0 } = {}) {
  collab.payment.releasedAt = new Date().toISOString();
  collab.payment.heldCents = 0;
  collab.payment.transferId = transferId;
  collab.payment.feeCents = feeCents;
  collab.status = "completed";
  collab.history.push(event("released", collab.payeeId, "Both parties present — payment released"));
  save();
  return collab;
}

export function assertCanCancel(collab, user) {
  if (!roleOf(collab, user)) throw httpError(403, "You are not part of this collab.");
  if (!["proposed", "accepted", "funded"].includes(collab.status)) {
    throw httpError(409, `Collab can't be cancelled while ${collab.status}.`);
  }
}

export function markCancelled(collab, user, { refundId = null, refunded = false } = {}) {
  if (refunded) {
    collab.payment.refundedAt = new Date().toISOString();
    collab.payment.refundId = refundId;
    collab.payment.heldCents = 0;
  }
  collab.status = "cancelled";
  collab.history.push(event("cancelled", user.id, "Collab cancelled"));
  save();
  return collab;
}

export function roleOf(collab, user) {
  if (collab.payerId === user.id) return "payer";
  if (collab.payeeId === user.id) return "payee";
  return null;
}

export function collabView(collab, user) {
  const role = roleOf(collab, user);
  return {
    id: collab.id,
    title: collab.title,
    description: collab.description,
    amountCents: collab.amountCents,
    depositCents: collab.depositCents,
    scheduledAt: collab.scheduledAt,
    location: collab.location,
    status: collab.status,
    role,
    payer: publicUser(getUser(collab.payerId)),
    payee: publicUser(getUser(collab.payeeId)),
    checkins: collab.checkins,
    myCheckinToken: role ? collab.checkinTokens[role] : null,
    payment: collab.payment,
    createdAt: collab.createdAt,
    history: collab.history,
  };
}

function event(type, userId, note) {
  return { type, userId, note, at: new Date().toISOString() };
}

export function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}
