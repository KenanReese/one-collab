import { randomUUID, randomBytes } from "node:crypto";
import { query, withTx } from "./db.js";
import { hashPassword } from "./auth.js";

/**
 * Postgres-backed repository. All reads/writes go through parameterized SQL;
 * money-affecting updates are single atomic statements or transactions.
 */

// ---------- row mapping ----------

function rowToUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    handle: row.handle,
    email: row.email,
    passwordHash: row.password_hash,
    balanceCents: row.balance_cents,
    stripeAccountId: row.stripe_account_id,
    stripeCustomerId: row.stripe_customer_id,
    bio: row.bio ?? "",
    avatarUrl: row.avatar_url,
    pushToken: row.push_token,
    role: row.role ?? "user",
    accountType: row.account_type ?? "influencer",
    kycStatus: row.kyc_status ?? "not_started",
    kyc: row.kyc ?? {},
    kycSubmittedAt: row.kyc_submitted_at ? row.kyc_submitted_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

function rowToCollab(row) {
  if (!row) return null;
  const campaign = {
    brief: row.campaign?.brief ?? null,
    platform: row.campaign?.platform ?? null,
    draftUrl: row.campaign?.draftUrl ?? null,
    draftNotes: row.campaign?.draftNotes ?? null,
    draftStatus: row.campaign?.draftStatus ?? "pending",
    draftFeedback: row.campaign?.draftFeedback ?? null,
    draftSubmittedAt: row.campaign?.draftSubmittedAt ?? null,
    draftReviewedAt: row.campaign?.draftReviewedAt ?? null,
    draftReviewedBy: row.campaign?.draftReviewedBy ?? null,
    deliverableUrl: row.campaign?.deliverableUrl ?? null,
    deliverableNotes: row.campaign?.deliverableNotes ?? null,
    deliveredAt: row.campaign?.deliveredAt ?? null,
    deliveredBy: row.campaign?.deliveredBy ?? null,
    reviewFeedback: row.campaign?.reviewFeedback ?? null,
    approvals: {
      payer: Boolean(row.campaign?.approvals?.payer),
      payee: Boolean(row.campaign?.approvals?.payee),
    },
  };
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    payerId: row.payer_id,
    payeeId: row.payee_id,
    amountCents: row.amount_cents,
    depositCents: row.deposit_cents,
    scheduledAt: row.scheduled_at.toISOString(),
    location: row.location,
    workflow: row.workflow ?? "in_person",
    campaign,
    status: row.status,
    checkins: row.checkins,
    checkinTokens: row.checkin_tokens,
    payment: row.payment,
    dispute: row.dispute ?? null,
    history: row.history,
    createdAt: row.created_at.toISOString(),
  };
}

const WORKFLOWS = new Set(["in_person", "brand_deal"]);

function normalizeWorkflow(workflow) {
  const value = typeof workflow === "string" ? workflow.trim().toLowerCase() : "in_person";
  if (!WORKFLOWS.has(value)) throw httpError(400, "workflow must be 'in_person' or 'brand_deal'.");
  return value;
}

function normalizeCampaign(workflow, campaign = {}) {
  if (workflow !== "brand_deal") {
    return {
      brief: null,
      platform: null,
      draftUrl: null,
      draftNotes: null,
      draftStatus: "pending",
      draftFeedback: null,
      draftSubmittedAt: null,
      draftReviewedAt: null,
      draftReviewedBy: null,
      deliverableUrl: null,
      deliverableNotes: null,
      deliveredAt: null,
      deliveredBy: null,
      reviewFeedback: null,
      approvals: { payer: false, payee: false },
    };
  }
  const brief = typeof campaign.brief === "string" ? campaign.brief.trim().slice(0, 500) : "";
  const platform = typeof campaign.platform === "string" ? campaign.platform.trim().slice(0, 80) : "";
  return {
    brief: brief || null,
    platform: platform || null,
    draftUrl: null,
    draftNotes: null,
    draftStatus: "pending",
    draftFeedback: null,
    draftSubmittedAt: null,
    draftReviewedAt: null,
    draftReviewedBy: null,
    deliverableUrl: null,
    deliverableNotes: null,
    deliveredAt: null,
    deliveredBy: null,
    reviewFeedback: null,
    approvals: { payer: false, payee: false },
  };
}

const KYC_STATUSES = new Set(["not_started", "pending", "verified", "rejected"]);

function signupBonusCents() {
  const parsed = Number(process.env.SIGNUP_BONUS_CENTS);
  if (!Number.isInteger(parsed) || parsed < 0) return 500;
  return parsed;
}

function normalizeKycSubmission(kyc) {
  if (!kyc || typeof kyc !== "object") return null;
  const legalName = typeof kyc.legalName === "string" ? kyc.legalName.trim() : "";
  const dob = typeof kyc.dob === "string" ? kyc.dob.trim() : "";
  const country = typeof kyc.country === "string" ? kyc.country.trim().toUpperCase() : "";
  const idNumberLast4 = typeof kyc.idNumberLast4 === "string" ? kyc.idNumberLast4.trim() : "";
  if (!legalName || !dob || !country || !idNumberLast4) {
    throw httpError(400, "kyc.legalName, kyc.dob, kyc.country and kyc.idNumberLast4 are required.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    throw httpError(400, "kyc.dob must be YYYY-MM-DD.");
  }
  if (!/^[A-Z]{2}$/.test(country)) {
    throw httpError(400, "kyc.country must be a 2-letter country code.");
  }
  if (!/^\d{4}$/.test(idNumberLast4)) {
    throw httpError(400, "kyc.idNumberLast4 must be exactly 4 digits.");
  }
  return {
    legalName: legalName.slice(0, 120),
    dob,
    country,
    idNumberLast4,
  };
}

function kycDecision(kycSubmission) {
  // Mock verifier: reserve 0000 as a failed verification case that requires resubmission.
  return kycSubmission.idNumberLast4 === "0000" ? "rejected" : "verified";
}

// ---------- users ----------

export async function createUser({ name, email, password, handle, kyc = null }) {
  const normalized = email.trim().toLowerCase();
  if (await findUserByEmail(normalized)) {
    throw httpError(409, "An account with that email already exists.");
  }
  const kycSubmission = normalizeKycSubmission(kyc);
  const kycStatus = kycSubmission ? kycDecision(kycSubmission) : "not_started";
  const passwordHash = await hashPassword(password);
  const bonusCents = signupBonusCents();
  const { rows } = await query(
    `INSERT INTO users (id, name, handle, email, password_hash, balance_cents, kyc_status, kyc, kyc_submitted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9) RETURNING *`,
    [
      randomUUID(),
      name.trim(),
      (handle ?? normalized.split("@")[0]).trim().toLowerCase(),
      normalized,
      passwordHash,
      bonusCents,
      kycStatus,
      JSON.stringify(kycSubmission ?? {}),
      kycSubmission ? new Date() : null,
    ]
  );
  return rowToUser(rows[0]);
}

export async function findUserByEmail(email) {
  const { rows } = await query(`SELECT * FROM users WHERE email = $1`, [email.trim().toLowerCase()]);
  return rowToUser(rows[0]);
}

export async function getUser(id) {
  const { rows } = await query(`SELECT * FROM users WHERE id = $1`, [id]);
  return rowToUser(rows[0]);
}

export async function updateUserPassword(userId, password) {
  const passwordHash = await hashPassword(password);
  await query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [userId, passwordHash]);
}

/**
 * Atomically add/remove wallet funds. Returns the updated user, or null if
 * the balance would go negative (insufficient funds).
 */
export async function adjustBalance(userId, deltaCents) {
  const { rows } = await query(
    `UPDATE users SET balance_cents = balance_cents + $2
     WHERE id = $1 AND balance_cents + $2 >= 0
     RETURNING *`,
    [userId, deltaCents]
  );
  return rowToUser(rows[0]);
}

export async function setStripeAccount(userId, accountId) {
  await query(`UPDATE users SET stripe_account_id = $2 WHERE id = $1`, [userId, accountId]);
}

export async function setStripeCustomer(userId, customerId) {
  await query(`UPDATE users SET stripe_customer_id = $2 WHERE id = $1`, [userId, customerId]);
}

export async function setPushToken(userId, token) {
  await query(`UPDATE users SET push_token = $2 WHERE id = $1`, [userId, token ?? null]);
}

export async function submitKyc(userId, kyc) {
  const submission = normalizeKycSubmission(kyc);
  const decision = kycDecision(submission);
  const { rows } = await query(
    `UPDATE users
     SET kyc = $2::jsonb,
         kyc_status = $3,
         kyc_submitted_at = now()
     WHERE id = $1 RETURNING *`,
    [userId, JSON.stringify(submission), decision]
  );
  return rowToUser(rows[0]);
}

export async function setKycStatus(userId, status) {
  const nextStatus = typeof status === "string" ? status.trim().toLowerCase() : "";
  if (!KYC_STATUSES.has(nextStatus)) throw httpError(400, "Invalid kyc status.");
  const { rows } = await query(`UPDATE users SET kyc_status = $2 WHERE id = $1 RETURNING *`, [userId, nextStatus]);
  return rowToUser(rows[0]);
}

function rowToWalletTransaction(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    amountCents: row.amount_cents,
    note: row.note,
    createdAt: row.created_at.toISOString(),
  };
}

export async function addWalletTransaction(userId, { type, amountCents, note = "" }) {
  const { rows } = await query(
    `INSERT INTO wallet_transactions (id, user_id, type, amount_cents, note)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [randomUUID(), userId, type, amountCents, note]
  );
  return rowToWalletTransaction(rows[0]);
}

export async function walletTransactionsForUser(userId, limit = 100) {
  const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 200) : 100;
  const { rows } = await query(
    `SELECT * FROM wallet_transactions
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, safeLimit]
  );
  return rows.map(rowToWalletTransaction);
}

/** Promote accounts listed in ADMIN_EMAILS (comma-separated) to admin on sign-in. */
export async function ensureAdminRole(user) {
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (user.role !== "admin" && admins.includes(user.email)) {
    await query(`UPDATE users SET role = 'admin' WHERE id = $1`, [user.id]);
    user.role = "admin";
  }
  return user;
}

export function publicUser(user) {
  if (!user) return null;
  const { id, name, handle, email, bio, avatarUrl, accountType, createdAt } = user;
  return { id, name, handle, email, bio: bio ?? "", avatarUrl: avatarUrl ?? null, accountType: accountType ?? "influencer", createdAt };
}

// ---------- collabs ----------

export async function createCollab({
  payer,
  payeeEmail,
  title,
  description,
  amountCents,
  depositCents,
  scheduledAt,
  location,
  workflow = "in_person",
  campaign = {},
}) {
  const payee = await findUserByEmail(payeeEmail);
  if (!payee) throw httpError(404, "No One Collab user found with that email. Ask them to sign up first.");
  if (payee.id === payer.id) throw httpError(400, "You can't start a collab with yourself.");
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw httpError(400, "Amount must be a positive number of cents.");
  if (!Number.isInteger(depositCents) || depositCents <= 0 || depositCents > amountCents) {
    throw httpError(400, "Deposit must be positive and no more than the total amount.");
  }
  const scheduled = new Date(scheduledAt);
  if (Number.isNaN(scheduled.getTime())) throw httpError(400, "scheduledAt must be a valid date.");
  const nextWorkflow = normalizeWorkflow(workflow);
  const campaignState = normalizeCampaign(nextWorkflow, campaign);

  const payment = {
    provider: null,
    heldCents: 0,
    releasedAt: null,
    refundedAt: null,
    paymentIntentId: null,
    transferId: null,
    refundId: null,
    feeCents: 0,
  };
  const { rows } = await query(
    `INSERT INTO collabs
       (id, title, description, payer_id, payee_id, amount_cents, deposit_cents, scheduled_at, location,
        workflow, campaign, status, checkins, checkin_tokens, payment, history)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'proposed',$12,$13,$14,$15)
     RETURNING *`,
    [
      randomUUID(),
      title.trim(),
      (description ?? "").trim(),
      payer.id,
      payee.id,
      amountCents,
      depositCents,
      scheduled.toISOString(),
      (location ?? "").trim(),
      nextWorkflow,
      JSON.stringify(campaignState),
      JSON.stringify({ payer: null, payee: null }),
      JSON.stringify({ payer: randomBytes(12).toString("hex"), payee: randomBytes(12).toString("hex") }),
      JSON.stringify(payment),
      JSON.stringify([event("created", payer.id, "Collab proposed")]),
    ]
  );
  return rowToCollab(rows[0]);
}

export async function getCollab(id) {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { rows } = await query(`SELECT * FROM collabs WHERE id = $1`, [id]);
  return rowToCollab(rows[0]);
}

export async function collabsForUser(userId) {
  const { rows } = await query(
    `SELECT * FROM collabs WHERE payer_id = $1 OR payee_id = $1 ORDER BY created_at DESC`,
    [userId]
  );
  return rows.map(rowToCollab);
}

async function appendHistory(collabId, evt) {
  await query(`UPDATE collabs SET history = history || $2::jsonb WHERE id = $1`, [collabId, JSON.stringify(evt)]);
}

export async function acceptCollab(collab, user) {
  if (user.id !== collab.payeeId) throw httpError(403, "Only the receiving collaborator can accept.");
  if (collab.status !== "proposed") throw httpError(409, `Collab can't be accepted while ${collab.status}.`);
  const { rows } = await query(
    `UPDATE collabs SET status = 'accepted' WHERE id = $1 AND status = 'proposed' RETURNING *`,
    [collab.id]
  );
  if (!rows[0]) throw httpError(409, "Collab can no longer be accepted.");
  await appendHistory(collab.id, event("accepted", user.id, "Collab accepted"));
  return getCollab(collab.id);
}

export async function proposeCollabTerms(
  collab,
  user,
  { title, description, amountCents, depositCents, scheduledAt, location, campaignBrief, contentPlatform }
) {
  if (user.id !== collab.payeeId) throw httpError(403, "Only the receiving collaborator can set terms.");
  if (collab.status !== "proposed") throw httpError(409, `Terms can only be set while proposed (currently ${collab.status}).`);
  const nextTitle = typeof title === "string" && title.trim() ? title.trim() : collab.title;
  const nextDescription = typeof description === "string" ? description.trim() : collab.description;
  const nextAmount = Number(amountCents);
  if (!Number.isInteger(nextAmount) || nextAmount <= 0) throw httpError(400, "amountCents must be a positive integer.");
  const nextDeposit = Number(depositCents ?? nextAmount);
  if (!Number.isInteger(nextDeposit) || nextDeposit <= 0 || nextDeposit > nextAmount) {
    throw httpError(400, "depositCents must be positive and no more than amountCents.");
  }
  const scheduled = new Date(scheduledAt);
  if (Number.isNaN(scheduled.getTime())) throw httpError(400, "scheduledAt must be a valid date.");
  const nextLocation = typeof location === "string" ? location.trim() : collab.location;
  const campaign = normalizeCampaign(collab.workflow, {
    brief: campaignBrief ?? collab.campaign?.brief ?? null,
    platform: contentPlatform ?? collab.campaign?.platform ?? null,
  });
  const { rows } = await query(
    `UPDATE collabs
     SET title = $2,
         description = $3,
         amount_cents = $4,
         deposit_cents = $5,
         scheduled_at = $6,
         location = $7,
         campaign = $8::jsonb,
         status = 'terms_proposed'
     WHERE id = $1 AND status = 'proposed'
     RETURNING *`,
    [
      collab.id,
      nextTitle,
      nextDescription,
      nextAmount,
      nextDeposit,
      scheduled.toISOString(),
      nextLocation,
      JSON.stringify(campaign),
    ]
  );
  if (!rows[0]) throw httpError(409, "Collab can no longer be updated.");
  await appendHistory(collab.id, event("terms_proposed", user.id, "Collaborator proposed final terms"));
  return getCollab(collab.id);
}

export async function acceptCollabTerms(collab, user) {
  if (user.id !== collab.payerId) throw httpError(403, "Only the requesting user can accept terms.");
  if (collab.status !== "terms_proposed") {
    throw httpError(409, `Terms can only be accepted while terms are pending (currently ${collab.status}).`);
  }
  const { rows } = await query(
    `UPDATE collabs SET status = 'accepted' WHERE id = $1 AND status = 'terms_proposed' RETURNING *`,
    [collab.id]
  );
  if (!rows[0]) throw httpError(409, "Terms can no longer be accepted.");
  await appendHistory(collab.id, event("terms_accepted", user.id, "Requester accepted terms"));
  return getCollab(collab.id);
}

export function assertCanFund(collab, user) {
  if (user.id !== collab.payerId) throw httpError(403, "Only the booking party can lock the deposit.");
  if (collab.status !== "accepted") {
    throw httpError(409, `Deposit can only be locked after acceptance (currently ${collab.status}).`);
  }
}

export async function setPaymentMeta(collabId, meta) {
  await query(`UPDATE collabs SET payment = payment || $2::jsonb WHERE id = $1`, [collabId, JSON.stringify(meta)]);
}

export async function markFunded(collab, user, paymentMeta = {}) {
  const { rows } = await query(
    `UPDATE collabs
     SET status = 'funded',
         payment = payment || $2::jsonb || jsonb_build_object('heldCents', amount_cents)
     WHERE id = $1 AND status <> 'funded'
     RETURNING *`,
    [collab.id, JSON.stringify(paymentMeta)]
  );
  if (rows[0]) {
    await appendHistory(
      collab.id,
      event("funded", user.id, `Locked $${(collab.amountCents / 100).toFixed(2)} in escrow`)
    );
  }
  return getCollab(collab.id);
}

/**
 * A participant checks in by scanning the OTHER participant's QR code.
 * Runs in a transaction with a row lock so concurrent scans can't race.
 */
export async function recordCheckIn(collab, user, scannedToken) {
  return withTx(async (tx) => {
    const { rows } = await tx.query(`SELECT * FROM collabs WHERE id = $1 FOR UPDATE`, [collab.id]);
    const fresh = rowToCollab(rows[0]);
    if (!fresh || fresh.status !== "funded") {
      throw httpError(409, `Check-in is only available once the deposit is locked (currently ${fresh?.status}).`);
    }
    const role = roleOf(fresh, user);
    if (!role) throw httpError(403, "You are not part of this collab.");
    const otherRole = role === "payer" ? "payee" : "payer";
    if (scannedToken !== fresh.checkinTokens[otherRole]) {
      throw httpError(400, "That QR code doesn't match the other collaborator for this collab.");
    }
    if (!fresh.checkins[role]) {
      fresh.checkins[role] = new Date().toISOString();
      const evt = event("checkin", user.id, `${role === "payer" ? "Booking party" : "Collaborator"} checked in`);
      await tx.query(
        `UPDATE collabs SET checkins = $2::jsonb, history = history || $3::jsonb WHERE id = $1`,
        [fresh.id, JSON.stringify(fresh.checkins), JSON.stringify(evt)]
      );
      fresh.history.push(evt);
    }
    return { collab: fresh, bothPresent: Boolean(fresh.checkins.payer && fresh.checkins.payee) };
  });
}

function assertCampaignWorkflow(collab) {
  if (collab.workflow !== "brand_deal") {
    throw httpError(409, "This collab uses in-person check-in. Brand-content verification is only for brand deals.");
  }
}

function sanitizeDeliverableUrl(raw) {
  const url = typeof raw === "string" ? raw.trim() : "";
  if (!url) throw httpError(400, "deliverableUrl is required.");
  if (!/^https:\/\//i.test(url) && !/^\/uploads\//i.test(url)) {
    throw httpError(400, "deliverableUrl must be an https URL or an uploaded media URL.");
  }
  return url.slice(0, 500);
}

export async function submitCampaignDelivery(collab, user, { deliverableUrl, deliverableNotes }) {
  assertCampaignWorkflow(collab);
  if (user.id !== collab.payeeId) throw httpError(403, "Only the influencer/collaborator can mark content as shared.");
  if (collab.status !== "funded") throw httpError(409, `Content can only be shared while funded (currently ${collab.status}).`);
  if (collab.campaign?.draftStatus !== "approved") {
    throw httpError(409, "Brand must approve the draft before posting on social platforms.");
  }
  const campaign = {
    ...(collab.campaign ?? {}),
    deliverableUrl: sanitizeDeliverableUrl(deliverableUrl),
    deliverableNotes: typeof deliverableNotes === "string" ? deliverableNotes.trim().slice(0, 500) : null,
    deliveredAt: new Date().toISOString(),
    deliveredBy: user.id,
    approvals: { payer: false, payee: true },
  };
  await query(`UPDATE collabs SET campaign = $2::jsonb WHERE id = $1`, [collab.id, JSON.stringify(campaign)]);
  await appendHistory(collab.id, event("content_shared", user.id, "Influencer marked branded content as shared"));
  return getCollab(collab.id);
}

export async function submitCampaignDraft(collab, user, { draftUrl, draftNotes }) {
  assertCampaignWorkflow(collab);
  if (user.id !== collab.payeeId) throw httpError(403, "Only the influencer/collaborator can submit draft content.");
  if (collab.status !== "funded") throw httpError(409, `Draft submission is only available while funded (currently ${collab.status}).`);
  const campaign = {
    ...(collab.campaign ?? {}),
    draftUrl: sanitizeDeliverableUrl(draftUrl),
    draftNotes: typeof draftNotes === "string" ? draftNotes.trim().slice(0, 500) : null,
    draftStatus: "pending_review",
    draftFeedback: null,
    draftSubmittedAt: new Date().toISOString(),
    draftReviewedAt: null,
    draftReviewedBy: null,
  };
  await query(`UPDATE collabs SET campaign = $2::jsonb WHERE id = $1`, [collab.id, JSON.stringify(campaign)]);
  await appendHistory(collab.id, event("draft_submitted", user.id, "Influencer submitted draft content for brand review"));
  return getCollab(collab.id);
}

export async function reviewCampaignDraft(collab, user, { approved, feedback }) {
  assertCampaignWorkflow(collab);
  if (user.id !== collab.payerId) throw httpError(403, "Only the brand/booking party can review draft content.");
  if (collab.status !== "funded") throw httpError(409, `Draft review is only available while funded (currently ${collab.status}).`);
  if (!collab.campaign?.draftUrl) throw httpError(409, "No draft has been submitted yet.");
  const isApproved = approved !== false;
  const campaign = {
    ...collab.campaign,
    draftStatus: isApproved ? "approved" : "changes_requested",
    draftFeedback: typeof feedback === "string" && feedback.trim() ? feedback.trim().slice(0, 500) : null,
    draftReviewedAt: new Date().toISOString(),
    draftReviewedBy: user.id,
  };
  await query(`UPDATE collabs SET campaign = $2::jsonb WHERE id = $1`, [collab.id, JSON.stringify(campaign)]);
  await appendHistory(
    collab.id,
    event(
      isApproved ? "draft_approved" : "draft_changes_requested",
      user.id,
      isApproved ? "Brand approved draft content for publishing" : "Brand requested draft changes before publishing"
    )
  );
  return getCollab(collab.id);
}

export async function verifyCampaignDelivery(collab, user, { approved, feedback }) {
  assertCampaignWorkflow(collab);
  const role = roleOf(collab, user);
  if (!role) throw httpError(403, "You are not part of this collab.");
  if (collab.status !== "funded") throw httpError(409, `Verification is only available while funded (currently ${collab.status}).`);
  if (!collab.campaign?.deliverableUrl) throw httpError(409, "Content hasn't been shared yet.");
  const nextApproved = approved !== false;
  const approvals = {
    payer: Boolean(collab.campaign.approvals?.payer),
    payee: Boolean(collab.campaign.approvals?.payee),
    [role]: nextApproved,
  };
  const campaign = {
    ...collab.campaign,
    approvals,
    reviewFeedback: typeof feedback === "string" && feedback.trim() ? feedback.trim().slice(0, 500) : null,
  };
  await query(`UPDATE collabs SET campaign = $2::jsonb WHERE id = $1`, [collab.id, JSON.stringify(campaign)]);
  await appendHistory(
    collab.id,
    event(
      nextApproved ? "content_verified" : "content_changes_requested",
      user.id,
      nextApproved ? `${role === "payer" ? "Brand" : "Influencer"} verified shared content` : `${role === "payer" ? "Brand" : "Influencer"} requested changes`
    )
  );
  return getCollab(collab.id);
}

export function isCampaignReadyForRelease(collab) {
  if (collab.workflow !== "brand_deal") return false;
  const approvals = collab.campaign?.approvals ?? {};
  return Boolean(collab.campaign?.deliverableUrl && approvals.payer && approvals.payee);
}

/**
 * Atomically claim the release so two simultaneous final check-ins can't pay out twice.
 */
export async function claimRelease(collabId) {
  const { rows } = await query(
    `UPDATE collabs SET status = 'releasing' WHERE id = $1 AND status = 'funded' RETURNING id`,
    [collabId]
  );
  return Boolean(rows[0]);
}

export async function revertRelease(collabId) {
  await query(`UPDATE collabs SET status = 'funded' WHERE id = $1 AND status = 'releasing'`, [collabId]);
}

export async function markReleased(collab, { transferId = null, feeCents = 0, note = "Both parties present — payment released" } = {}) {
  await query(
    `UPDATE collabs
     SET status = 'completed',
         payment = payment || $2::jsonb
     WHERE id = $1`,
    [
      collab.id,
      JSON.stringify({ releasedAt: new Date().toISOString(), heldCents: 0, transferId, feeCents }),
    ]
  );
  await appendHistory(collab.id, event("released", collab.payeeId, note));
  return getCollab(collab.id);
}

export function assertCanCancel(collab, user) {
  if (!roleOf(collab, user)) throw httpError(403, "You are not part of this collab.");
  if (!["proposed", "terms_proposed", "accepted", "funded"].includes(collab.status)) {
    throw httpError(409, `Collab can't be cancelled while ${collab.status}.`);
  }
}

// ---------- disputes ----------

/**
 * Either party on a funded collab can report a no-show / problem. Escrow stays
 * frozen until the other party concedes (refund or release) or the opener withdraws.
 */
export async function openDispute(collab, user, reason) {
  if (!roleOf(collab, user)) throw httpError(403, "You are not part of this collab.");
  if (collab.status !== "funded") {
    throw httpError(409, `Disputes can only be opened while funds are locked (currently ${collab.status}).`);
  }
  if (!reason || !reason.trim()) throw httpError(400, "Describe what went wrong.");
  const dispute = {
    openedBy: user.id,
    reason: reason.trim().slice(0, 500),
    openedAt: new Date().toISOString(),
    resolution: null,
    resolvedAt: null,
    resolvedBy: null,
  };
  const { rows } = await query(
    `UPDATE collabs SET status = 'disputed', dispute = $2::jsonb WHERE id = $1 AND status = 'funded' RETURNING id`,
    [collab.id, JSON.stringify(dispute)]
  );
  if (!rows[0]) throw httpError(409, "Dispute could not be opened.");
  await appendHistory(collab.id, event("dispute_opened", user.id, `Dispute opened: ${dispute.reason}`));
  return getCollab(collab.id);
}

export async function withdrawDispute(collab, user) {
  if (collab.status !== "disputed") throw httpError(409, "There is no open dispute.");
  if (collab.dispute?.openedBy !== user.id) {
    throw httpError(403, "Only the person who opened the dispute can withdraw it.");
  }
  await query(
    `UPDATE collabs SET status = 'funded', dispute = NULL WHERE id = $1 AND status = 'disputed'`,
    [collab.id]
  );
  await appendHistory(collab.id, event("dispute_withdrawn", user.id, "Dispute withdrawn — escrow active again"));
  return getCollab(collab.id);
}

export function assertCanResolveDispute(collab, user, outcome) {
  if (!roleOf(collab, user)) throw httpError(403, "You are not part of this collab.");
  if (collab.status !== "disputed") throw httpError(409, "There is no open dispute.");
  if (collab.dispute?.openedBy === user.id) {
    throw httpError(403, "The other party must resolve the dispute (you can withdraw it).");
  }
  if (!["refund", "release"].includes(outcome)) {
    throw httpError(400, "outcome must be 'refund' (money back to the payer) or 'release' (pay the collaborator).");
  }
}

export async function resolveDispute(collab, user, outcome, paymentMeta = {}) {
  const status = outcome === "refund" ? "cancelled" : "completed";
  const paymentPatch =
    outcome === "refund"
      ? { refundedAt: new Date().toISOString(), refundId: paymentMeta.refundId ?? null, heldCents: 0 }
      : {
          releasedAt: new Date().toISOString(),
          transferId: paymentMeta.transferId ?? null,
          feeCents: paymentMeta.feeCents ?? 0,
          heldCents: 0,
        };
  const dispute = {
    ...collab.dispute,
    resolution: outcome,
    resolvedAt: new Date().toISOString(),
    resolvedBy: user.id,
  };
  await query(
    `UPDATE collabs SET status = $2, payment = payment || $3::jsonb, dispute = $4::jsonb WHERE id = $1`,
    [collab.id, status, JSON.stringify(paymentPatch), JSON.stringify(dispute)]
  );
  await appendHistory(
    collab.id,
    event(
      "dispute_resolved",
      user.id,
      outcome === "refund" ? "Dispute resolved — payer refunded" : "Dispute resolved — payment released"
    )
  );
  return getCollab(collab.id);
}

export async function markCancelled(collab, user, { refundId = null, refunded = false } = {}) {
  const paymentPatch = refunded
    ? { refundedAt: new Date().toISOString(), refundId, heldCents: 0 }
    : {};
  await query(
    `UPDATE collabs SET status = 'cancelled', payment = payment || $2::jsonb WHERE id = $1`,
    [collab.id, JSON.stringify(paymentPatch)]
  );
  await appendHistory(collab.id, event("cancelled", user.id, "Collab cancelled"));
  return getCollab(collab.id);
}

// ---------- views & helpers ----------

export function roleOf(collab, user) {
  if (collab.payerId === user.id) return "payer";
  if (collab.payeeId === user.id) return "payee";
  return null;
}

export async function collabView(collab, user) {
  const role = roleOf(collab, user);
  const { rows } = await query(`SELECT * FROM users WHERE id = $1 OR id = $2`, [collab.payerId, collab.payeeId]);
  const byId = new Map(rows.map((r) => [r.id, rowToUser(r)]));
  return {
    id: collab.id,
    title: collab.title,
    description: collab.description,
    amountCents: collab.amountCents,
    depositCents: collab.depositCents,
    scheduledAt: collab.scheduledAt,
    location: collab.location,
    workflow: collab.workflow,
    campaign: collab.campaign,
    status: collab.status === "releasing" ? "funded" : collab.status,
    role,
    payer: publicUser(byId.get(collab.payerId)),
    payee: publicUser(byId.get(collab.payeeId)),
    checkins: collab.checkins,
    myCheckinToken: role ? collab.checkinTokens[role] : null,
    payment: collab.payment,
    dispute: collab.dispute ?? null,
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
