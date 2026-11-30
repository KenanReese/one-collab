import { randomUUID, randomBytes } from "node:crypto";
import { query } from "./db.js";
import { httpError, publicUser, getUser } from "./store.js";

const UUID_RE = /^[0-9a-f-]{36}$/i;

function hostFromRow(row) {
  return publicUser({
    id: row.host_id,
    name: row.host_name,
    handle: row.host_handle,
    email: row.host_email,
    bio: row.host_bio,
    avatarUrl: row.host_avatar_url,
    createdAt: row.host_created_at.toISOString(),
  });
}

const EVENT_SELECT = `
  SELECT e.*,
         u.name AS host_name, u.handle AS host_handle, u.email AS host_email,
         u.bio AS host_bio, u.avatar_url AS host_avatar_url, u.created_at AS host_created_at,
         (SELECT count(*)::int FROM tickets t WHERE t.event_id = e.id AND t.status IN ('paid','redeemed')) AS sold
  FROM events e JOIN users u ON u.id = e.host_id`;

function eventRow(row, viewerId, myTicket = null) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    imageUrl: row.image_url,
    startsAt: row.starts_at.toISOString(),
    location: row.location,
    priceCents: row.price_cents,
    gatePriceCents: row.gate_price_cents,
    capacity: row.capacity,
    sold: row.sold,
    soldOut: row.capacity != null && row.sold >= row.capacity,
    isHost: row.host_id === viewerId,
    host: hostFromRow(row),
    myTicket,
    createdAt: row.created_at.toISOString(),
  };
}

export function ticketView(row) {
  return {
    id: row.id,
    eventId: row.event_id,
    priceCents: row.price_cents,
    status: row.status,
    qrToken: row.status === "paid" || row.status === "redeemed" ? row.qr_token : null,
    redeemedAt: row.redeemed_at ? row.redeemed_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

async function myTicketFor(eventIds, viewerId) {
  const map = new Map();
  if (eventIds.length === 0) return map;
  const { rows } = await query(
    `SELECT * FROM tickets WHERE buyer_id = $2 AND event_id = ANY($1) AND status <> 'refunded'`,
    [eventIds, viewerId]
  );
  for (const r of rows) map.set(r.event_id, ticketView(r));
  return map;
}

export async function createEvent(host, { title, description, imageUrl, startsAt, location, priceCents, gatePriceCents, capacity }) {
  if (!title || !title.trim()) throw httpError(400, "Event title is required.");
  if (!Number.isInteger(priceCents) || priceCents <= 0) {
    throw httpError(400, "Presale price must be a positive number of cents.");
  }
  const starts = new Date(startsAt);
  if (Number.isNaN(starts.getTime())) throw httpError(400, "startsAt must be a valid date.");
  const { rows } = await query(
    `INSERT INTO events (id, host_id, title, description, image_url, starts_at, location, price_cents, gate_price_cents, capacity)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [
      randomUUID(),
      host.id,
      title.trim(),
      (description ?? "").trim(),
      imageUrl ?? null,
      starts.toISOString(),
      (location ?? "").trim(),
      priceCents,
      Number.isInteger(gatePriceCents) && gatePriceCents > 0 ? gatePriceCents : null,
      Number.isInteger(capacity) && capacity > 0 ? capacity : null,
    ]
  );
  return getEvent(rows[0].id, host.id);
}

export async function getEvent(id, viewerId) {
  if (!UUID_RE.test(id ?? "")) throw httpError(404, "Event not found.");
  const { rows } = await query(`${EVENT_SELECT} WHERE e.id = $1`, [id]);
  if (!rows[0]) throw httpError(404, "Event not found.");
  const tickets = await myTicketFor([id], viewerId);
  return eventRow(rows[0], viewerId, tickets.get(id) ?? null);
}

/** Upcoming events (soonest first), plus any past events the viewer hosts or holds a ticket to. */
export async function listEvents(viewerId) {
  const { rows } = await query(
    `${EVENT_SELECT}
     WHERE e.starts_at > now() - interval '12 hours'
        OR e.host_id = $1
        OR EXISTS (SELECT 1 FROM tickets t WHERE t.event_id = e.id AND t.buyer_id = $1 AND t.status <> 'refunded')
     ORDER BY e.starts_at ASC LIMIT 50`,
    [viewerId]
  );
  const tickets = await myTicketFor(rows.map((r) => r.id), viewerId);
  return rows.map((r) => eventRow(r, viewerId, tickets.get(r.id) ?? null));
}

/** Creates a pending ticket (claims capacity). Payment moves it to paid. */
export async function createPendingTicket(event, buyer) {
  if (event.isHost) throw httpError(400, "You're hosting this event — no ticket needed.");
  if (new Date(event.startsAt) < new Date()) throw httpError(409, "This event has already started.");
  if (event.soldOut) throw httpError(409, "This event is sold out.");
  const existing = await query(
    `SELECT * FROM tickets WHERE event_id = $1 AND buyer_id = $2 AND status <> 'refunded'`,
    [event.id, buyer.id]
  );
  if (existing.rows[0]) {
    if (existing.rows[0].status === "pending") return existing.rows[0];
    throw httpError(409, "You already have a ticket to this event.");
  }
  const { rows } = await query(
    `INSERT INTO tickets (id, event_id, buyer_id, price_cents, qr_token)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [randomUUID(), event.id, buyer.id, event.priceCents, randomBytes(12).toString("hex")]
  );
  return rows[0];
}

export async function getTicket(id) {
  if (!UUID_RE.test(id ?? "")) return null;
  const { rows } = await query(`SELECT * FROM tickets WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function markTicketPaid(ticketId, meta = {}) {
  const { rows } = await query(
    `UPDATE tickets SET status = 'paid', payment_intent_id = COALESCE($2, payment_intent_id)
     WHERE id = $1 AND status = 'pending' RETURNING *`,
    [ticketId, meta.paymentIntentId ?? null]
  );
  return rows[0] ?? null;
}

export async function setTicketPaymentIntent(ticketId, paymentIntentId) {
  await query(`UPDATE tickets SET payment_intent_id = $2 WHERE id = $1`, [ticketId, paymentIntentId]);
}

export async function myTickets(viewerId) {
  const { rows } = await query(
    `SELECT t.*, e.title, e.starts_at AS event_starts_at, e.location AS event_location
     FROM tickets t JOIN events e ON e.id = t.event_id
     WHERE t.buyer_id = $1 AND t.status <> 'refunded'
     ORDER BY e.starts_at ASC`,
    [viewerId]
  );
  return rows.map((r) => ({
    ...ticketView(r),
    event: { id: r.event_id, title: r.title, startsAt: r.event_starts_at.toISOString(), location: r.event_location },
  }));
}

/** Host scans an attendee's ticket QR at the door. */
export async function redeemTicket(host, eventId, qrToken) {
  const event = await getEvent(eventId, host.id);
  if (!event.isHost) throw httpError(403, "Only the event host can scan tickets.");
  if (!qrToken) throw httpError(400, "Scanned ticket code is required.");
  const { rows } = await query(
    `SELECT * FROM tickets WHERE event_id = $1 AND qr_token = $2`,
    [eventId, qrToken]
  );
  const ticket = rows[0];
  if (!ticket || ticket.status === "pending") throw httpError(404, "No valid ticket found for that code.");
  const buyer = publicUser(await getUser(ticket.buyer_id));
  if (ticket.status === "redeemed") {
    throw httpError(409, `Already scanned in${buyer ? ` — ${buyer.name}` : ""} (${new Date(ticket.redeemed_at).toLocaleString()}).`);
  }
  const { rows: updated } = await query(
    `UPDATE tickets SET status = 'redeemed', redeemed_at = now() WHERE id = $1 AND status = 'paid' RETURNING *`,
    [ticket.id]
  );
  if (!updated[0]) throw httpError(409, "Ticket could not be redeemed.");
  return { ticket: ticketView(updated[0]), attendee: buyer };
}
