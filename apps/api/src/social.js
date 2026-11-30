import { randomUUID } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { query } from "./db.js";
import { httpError, publicUser, getUser } from "./store.js";

export const UPLOADS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "uploads");

const UUID_RE = /^[0-9a-f-]{36}$/i;

function userRow(row) {
  return publicUser({
    id: row.id,
    name: row.name,
    handle: row.handle,
    email: row.email,
    bio: row.bio,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at.toISOString(),
  });
}

// ---------- uploads ----------

/**
 * Accepts a base64 data URL or raw base64 JPEG/PNG, writes it to local disk and
 * returns a served URL. Swap for S3/R2 in production.
 */
export function saveImage(imageBase64) {
  if (!imageBase64 || typeof imageBase64 !== "string") {
    throw httpError(400, "imageBase64 is required.");
  }
  const match = imageBase64.match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/s);
  const ext = match ? (match[1] === "png" ? "png" : match[1] === "webp" ? "webp" : "jpg") : "jpg";
  const data = match ? match[2] : imageBase64;
  let buffer;
  try {
    buffer = Buffer.from(data, "base64");
  } catch {
    throw httpError(400, "Invalid image data.");
  }
  if (buffer.length < 50) throw httpError(400, "Invalid image data.");
  if (buffer.length > 8 * 1024 * 1024) throw httpError(413, "Image too large (max 8 MB).");
  mkdirSync(UPLOADS_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  writeFileSync(path.join(UPLOADS_DIR, name), buffer);
  return { url: `/uploads/${name}` };
}

// ---------- profile ----------

export async function updateProfile(userId, { bio, avatarUrl, name }) {
  const { rows } = await query(
    `UPDATE users SET
       bio = COALESCE($2, bio),
       avatar_url = COALESCE($3, avatar_url),
       name = COALESCE($4, name)
     WHERE id = $1 RETURNING *`,
    [userId, bio ?? null, avatarUrl ?? null, name ?? null]
  );
  return rows[0] ? userRow(rows[0]) : null;
}

export async function getProfile(userId, viewerId) {
  if (!UUID_RE.test(userId ?? "")) throw httpError(404, "Profile not found.");
  const user = await getUser(userId);
  if (!user) throw httpError(404, "Profile not found.");
  const [{ rows: counts }, { rows: following }, posts] = await Promise.all([
    query(
      `SELECT
         (SELECT count(*)::int FROM follows WHERE followee_id = $1) AS followers,
         (SELECT count(*)::int FROM follows WHERE follower_id = $1) AS following,
         (SELECT count(*)::int FROM posts WHERE user_id = $1) AS posts`,
      [userId]
    ),
    query(`SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = $2`, [viewerId, userId]),
    postsForUser(userId),
  ]);
  return {
    user: publicUser(user),
    followers: counts[0].followers,
    following: counts[0].following,
    postCount: counts[0].posts,
    isFollowing: following.length > 0,
    isMe: viewerId === userId,
    posts,
  };
}

export async function searchUsers(q, viewerId) {
  const { rows } = await query(
    `SELECT * FROM users
     WHERE (name ILIKE $1 OR handle ILIKE $1 OR email ILIKE $1) AND id <> $2
     ORDER BY name LIMIT 20`,
    [`%${q}%`, viewerId]
  );
  return rows.map(userRow);
}

// ---------- follows ----------

export async function follow(followerId, followeeId) {
  if (!UUID_RE.test(followeeId ?? "") || followerId === followeeId) {
    throw httpError(400, "You can't follow that account.");
  }
  if (!(await getUser(followeeId))) throw httpError(404, "User not found.");
  await query(
    `INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [followerId, followeeId]
  );
}

export async function unfollow(followerId, followeeId) {
  await query(`DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2`, [followerId, followeeId]);
}

// ---------- posts ----------

const POST_SELECT = `
  SELECT p.*, u.name, u.handle, u.email, u.bio, u.avatar_url, u.created_at AS user_created_at
  FROM posts p JOIN users u ON u.id = p.user_id`;

function postRow(row, viewerId) {
  return {
    id: row.id,
    imageUrl: row.image_url,
    caption: row.caption,
    createdAt: row.created_at.toISOString(),
    isMine: row.user_id === viewerId,
    user: publicUser({
      id: row.user_id,
      name: row.name,
      handle: row.handle,
      email: row.email,
      bio: row.bio,
      avatarUrl: row.avatar_url,
      createdAt: row.user_created_at.toISOString(),
    }),
  };
}

export async function createPost(userId, { imageUrl, caption }) {
  if (!imageUrl) throw httpError(400, "imageUrl is required.");
  const { rows } = await query(
    `INSERT INTO posts (id, user_id, image_url, caption) VALUES ($1, $2, $3, $4) RETURNING id`,
    [randomUUID(), userId, imageUrl, (caption ?? "").trim()]
  );
  const { rows: full } = await query(`${POST_SELECT} WHERE p.id = $1`, [rows[0].id]);
  return postRow(full[0], userId);
}

export async function deletePost(userId, postId) {
  const { rows } = await query(`DELETE FROM posts WHERE id = $1 AND user_id = $2 RETURNING id`, [postId, userId]);
  if (!rows[0]) throw httpError(404, "Post not found.");
}

/** Global public feed, newest first (follow-weighted feeds come later). */
export async function feed(viewerId, { limit = 50 } = {}) {
  const { rows } = await query(`${POST_SELECT} ORDER BY p.created_at DESC LIMIT $1`, [limit]);
  const followedIds = new Set(
    (await query(`SELECT followee_id FROM follows WHERE follower_id = $1`, [viewerId])).rows.map(
      (r) => r.followee_id
    )
  );
  return rows.map((r) => ({ ...postRow(r, viewerId), isFollowing: followedIds.has(r.user_id) }));
}

export async function postsForUser(userId) {
  const { rows } = await query(`${POST_SELECT} WHERE p.user_id = $1 ORDER BY p.created_at DESC`, [userId]);
  return rows.map((r) => postRow(r, userId));
}

// ---------- messages ----------

export async function sendMessage(senderId, recipientId, body) {
  if (!UUID_RE.test(recipientId ?? "") || recipientId === senderId) {
    throw httpError(400, "Pick someone else to message.");
  }
  if (!body || !body.trim()) throw httpError(400, "Message can't be empty.");
  if (!(await getUser(recipientId))) throw httpError(404, "User not found.");
  const { rows } = await query(
    `INSERT INTO messages (id, sender_id, recipient_id, body) VALUES ($1, $2, $3, $4) RETURNING *`,
    [randomUUID(), senderId, recipientId, body.trim().slice(0, 2000)]
  );
  return messageRow(rows[0], senderId);
}

function messageRow(row, viewerId) {
  return {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    body: row.body,
    mine: row.sender_id === viewerId,
    createdAt: row.created_at.toISOString(),
  };
}

export async function thread(userId, otherId, { limit = 100 } = {}) {
  const { rows } = await query(
    `SELECT * FROM messages
     WHERE (sender_id = $1 AND recipient_id = $2) OR (sender_id = $2 AND recipient_id = $1)
     ORDER BY created_at ASC LIMIT $3`,
    [userId, otherId, limit]
  );
  return rows.map((r) => messageRow(r, userId));
}

/** One row per counterpart with the latest message. */
export async function conversations(userId) {
  const { rows } = await query(
    `SELECT DISTINCT ON (other_id) * FROM (
       SELECT m.*, CASE WHEN m.sender_id = $1 THEN m.recipient_id ELSE m.sender_id END AS other_id
       FROM messages m
       WHERE m.sender_id = $1 OR m.recipient_id = $1
     ) sub
     ORDER BY other_id, created_at DESC`,
    [userId]
  );
  const result = await Promise.all(
    rows.map(async (row) => ({
      user: publicUser(await getUser(row.other_id)),
      lastMessage: messageRow(row, userId),
    }))
  );
  return result.sort((a, b) => b.lastMessage.createdAt.localeCompare(a.lastMessage.createdAt));
}
