import { query } from "./db.js";
import { httpError } from "./store.js";

/**
 * Admin monitoring: platform stats, content moderation, and transaction views.
 */

export async function stats() {
  const { rows } = await query(`
    SELECT
      (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM posts) AS posts,
      (SELECT count(*)::int FROM comments) AS comments,
      (SELECT count(*)::int FROM events) AS events,
      (SELECT count(*)::int FROM tickets WHERE status IN ('paid','redeemed')) AS tickets_sold,
      (SELECT count(*)::int FROM collabs) AS collabs,
      (SELECT count(*)::int FROM collabs WHERE status = 'funded') AS collabs_funded,
      (SELECT count(*)::int FROM collabs WHERE status = 'disputed') AS collabs_disputed,
      (SELECT count(*)::int FROM collabs WHERE status = 'completed') AS collabs_completed,
      (SELECT COALESCE(sum((payment->>'heldCents')::int), 0)::int FROM collabs WHERE status IN ('funded','disputed')) AS escrow_held_cents,
      (SELECT COALESCE(sum((payment->>'feeCents')::int), 0)::int FROM collabs WHERE status = 'completed') AS collab_fees_cents,
      (SELECT COALESCE(sum(round(price_cents * 0.03)), 0)::int FROM tickets WHERE status IN ('paid','redeemed')) AS ticket_fees_cents,
      (SELECT COALESCE(sum(price_cents), 0)::int FROM tickets WHERE status IN ('paid','redeemed')) AS ticket_volume_cents,
      (SELECT COALESCE(sum(amount_cents), 0)::int FROM collabs WHERE status = 'completed') AS collab_volume_cents
  `);
  const s = rows[0];
  return {
    users: s.users,
    posts: s.posts,
    comments: s.comments,
    events: s.events,
    ticketsSold: s.tickets_sold,
    collabs: {
      total: s.collabs,
      funded: s.collabs_funded,
      disputed: s.collabs_disputed,
      completed: s.collabs_completed,
    },
    escrowHeldCents: s.escrow_held_cents,
    feesEarnedCents: s.collab_fees_cents + s.ticket_fees_cents,
    volumeCents: s.ticket_volume_cents + s.collab_volume_cents,
  };
}

export async function listPosts({ limit = 100 } = {}) {
  const { rows } = await query(
    `SELECT p.id, p.image_url, p.caption, p.created_at, u.id AS user_id, u.name, u.handle, u.email,
            (SELECT count(*)::int FROM comments c WHERE c.post_id = p.id) AS comment_count,
            (SELECT count(*)::int FROM reactions r WHERE r.post_id = p.id) AS reaction_count
     FROM posts p JOIN users u ON u.id = p.user_id
     ORDER BY p.created_at DESC LIMIT $1`,
    [limit]
  );
  return rows.map((r) => ({
    id: r.id,
    imageUrl: r.image_url,
    caption: r.caption,
    createdAt: r.created_at.toISOString(),
    commentCount: r.comment_count,
    reactionCount: r.reaction_count,
    user: { id: r.user_id, name: r.name, handle: r.handle, email: r.email },
  }));
}

/** Admin moderation: remove any post (cascades reactions/comments). */
export async function removePost(postId) {
  const { rows } = await query(`DELETE FROM posts WHERE id = $1 RETURNING id`, [postId]);
  if (!rows[0]) throw httpError(404, "Post not found.");
}

export async function listTransactions({ limit = 100 } = {}) {
  const [collabs, tickets] = await Promise.all([
    query(
      `SELECT c.id, c.title, c.amount_cents, c.status, c.payment, c.dispute, c.created_at,
              payer.name AS payer_name, payer.email AS payer_email,
              payee.name AS payee_name, payee.email AS payee_email
       FROM collabs c
       JOIN users payer ON payer.id = c.payer_id
       JOIN users payee ON payee.id = c.payee_id
       ORDER BY c.created_at DESC LIMIT $1`,
      [limit]
    ),
    query(
      `SELECT t.id, t.price_cents, t.status, t.created_at, t.redeemed_at,
              e.title AS event_title, buyer.name AS buyer_name, buyer.email AS buyer_email,
              host.name AS host_name
       FROM tickets t
       JOIN events e ON e.id = t.event_id
       JOIN users buyer ON buyer.id = t.buyer_id
       JOIN users host ON host.id = e.host_id
       ORDER BY t.created_at DESC LIMIT $1`,
      [limit]
    ),
  ]);
  return {
    collabs: collabs.rows.map((r) => ({
      id: r.id,
      title: r.title,
      amountCents: r.amount_cents,
      status: r.status,
      heldCents: Number(r.payment?.heldCents ?? 0),
      feeCents: Number(r.payment?.feeCents ?? 0),
      disputeReason: r.dispute?.reason ?? null,
      payer: { name: r.payer_name, email: r.payer_email },
      payee: { name: r.payee_name, email: r.payee_email },
      createdAt: r.created_at.toISOString(),
    })),
    tickets: tickets.rows.map((r) => ({
      id: r.id,
      eventTitle: r.event_title,
      priceCents: r.price_cents,
      status: r.status,
      buyer: { name: r.buyer_name, email: r.buyer_email },
      hostName: r.host_name,
      createdAt: r.created_at.toISOString(),
      redeemedAt: r.redeemed_at ? r.redeemed_at.toISOString() : null,
    })),
  };
}

export async function listUsers({ limit = 200 } = {}) {
  const { rows } = await query(
    `SELECT id, name, handle, email, role, balance_cents, stripe_account_id, created_at,
            (SELECT count(*)::int FROM posts p WHERE p.user_id = users.id) AS post_count
     FROM users ORDER BY created_at DESC LIMIT $1`,
    [limit]
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    handle: r.handle,
    email: r.email,
    role: r.role,
    balanceCents: r.balance_cents,
    hasPayouts: Boolean(r.stripe_account_id),
    postCount: r.post_count,
    createdAt: r.created_at.toISOString(),
  }));
}
