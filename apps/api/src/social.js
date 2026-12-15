import { randomUUID } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Storage } from "@google-cloud/storage";
import { query } from "./db.js";
import { httpError, publicUser, getUser } from "./store.js";

export const UPLOADS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "uploads");
const GCS_BUCKET = process.env.GCS_BUCKET?.trim();
const GCS_PROJECT_ID = process.env.GCS_PROJECT_ID?.trim();
const GCS_CLIENT_EMAIL = process.env.GCS_CLIENT_EMAIL?.trim();
const GCS_PRIVATE_KEY = process.env.GCS_PRIVATE_KEY?.replace(/\\n/g, "\n");
const GCS_PUBLIC_BASE_URL = process.env.GCS_PUBLIC_BASE_URL?.trim();
const GCS_UPLOAD_PREFIX = (process.env.GCS_UPLOAD_PREFIX?.trim() || "UserProfileImages").replace(/^\/+|\/+$/g, "");
const gcsEnabled = Boolean(GCS_BUCKET && GCS_PROJECT_ID && GCS_CLIENT_EMAIL && GCS_PRIVATE_KEY);
let gcsBucket = null;

function getGcsBucket() {
  if (!gcsEnabled) return null;
  if (gcsBucket) return gcsBucket;
  const storage = new Storage({
    projectId: GCS_PROJECT_ID,
    credentials: {
      client_email: GCS_CLIENT_EMAIL,
      private_key: GCS_PRIVATE_KEY,
    },
  });
  gcsBucket = storage.bucket(GCS_BUCKET);
  return gcsBucket;
}

async function uploadToGcs(buffer, ext, mime) {
  const bucket = getGcsBucket();
  if (!bucket) return null;
  const objectName = `${GCS_UPLOAD_PREFIX}/${randomUUID()}.${ext}`;
  const file = bucket.file(objectName);
  await file.save(buffer, {
    metadata: {
      contentType: mime,
      cacheControl: "public, max-age=31536000, immutable",
    },
    resumable: false,
    validation: "crc32c",
  });
  const base = (GCS_PUBLIC_BASE_URL || `https://storage.googleapis.com/${GCS_BUCKET}`).replace(/\/+$/g, "");
  return `${base}/${objectName}`;
}

const UUID_RE = /^[0-9a-f-]{36}$/i;
const HANDLE_RE = /^[a-z0-9._]{3,24}$/;
const CHAT_CALL_TYPE = new Set(["voice", "video"]);

function userRow(row) {
  return publicUser({
    id: row.id,
    name: row.name,
    handle: row.handle,
    email: row.email,
    bio: row.bio,
    avatarUrl: row.avatar_url,
    accountType: row.account_type,
    createdAt: row.created_at.toISOString(),
  });
}

// ---------- uploads ----------

/**
 * Accepts a base64 data URL or raw base64 JPEG/PNG, writes it to local disk and
 * returns a served URL. Swap for S3/R2 in production.
 */
export async function saveImage(imageBase64) {
  return saveMedia(imageBase64, { allowVideo: false });
}

/** Like saveImage but also accepts short videos (stories). */
export async function saveMedia(mediaBase64, { allowVideo = true } = {}) {
  if (!mediaBase64 || typeof mediaBase64 !== "string") {
    throw httpError(400, "media data is required.");
  }
  const match = mediaBase64.match(
    /^data:(image\/(?:png|jpe?g|webp|gif)|video\/(?:mp4|quicktime|webm));base64,(.+)$/s
  );
  const mime = match ? match[1] : "image/jpeg";
  const isVideo = mime.startsWith("video/");
  if (isVideo && !allowVideo) throw httpError(400, "Only images are allowed here.");
  const ext = isVideo
    ? mime === "video/quicktime"
      ? "mov"
      : mime === "video/webm"
      ? "webm"
      : "mp4"
    : mime === "image/gif"
    ? "gif"
    : mime === "image/png"
    ? "png"
    : mime === "image/webp"
    ? "webp"
    : "jpg";
  const data = match ? match[2] : mediaBase64;
  let buffer;
  try {
    buffer = Buffer.from(data, "base64");
  } catch {
    throw httpError(400, "Invalid media data.");
  }
  if (buffer.length < 20) throw httpError(400, "Invalid media data.");
  const maxBytes = (isVideo ? 40 : 8) * 1024 * 1024;
  if (buffer.length > maxBytes) {
    throw httpError(413, `File too large (max ${isVideo ? 40 : 8} MB).`);
  }
  const mediaType = isVideo ? "video" : ext === "gif" ? "gif" : "image";
  const gcsUrl = await uploadToGcs(buffer, ext, mime);
  if (gcsUrl) return { url: gcsUrl, mediaType };

  mkdirSync(UPLOADS_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  writeFileSync(path.join(UPLOADS_DIR, name), buffer);
  return { url: `/uploads/${name}`, mediaType };
}

// ---------- profile ----------

function normalizeHandle(handle) {
  const raw = String(handle ?? "").trim().toLowerCase().replace(/^@+/, "");
  if (!raw) throw httpError(400, "Public username is required.");
  if (!HANDLE_RE.test(raw)) {
    throw httpError(400, "Public username must be 3-24 chars using letters, numbers, dots, or underscores.");
  }
  return raw;
}

function normalizeAccountType(accountType) {
  if (accountType == null) return null;
  const value = String(accountType).trim().toLowerCase();
  if (!["influencer", "brand", "both"].includes(value)) {
    throw httpError(400, "accountType must be 'influencer', 'brand', or 'both'.");
  }
  return value;
}

export async function updateProfile(userId, { bio, avatarUrl, name, handle, accountType }) {
  const nextHandle = handle == null ? null : normalizeHandle(handle);
  const nextAccountType = normalizeAccountType(accountType);
  if (nextHandle) {
    const existing = await query(
      `SELECT 1 FROM users WHERE lower(handle) = lower($1) AND id <> $2 LIMIT 1`,
      [nextHandle, userId]
    );
    if (existing.rows.length > 0) throw httpError(409, "That public username is already taken.");
  }
  const { rows } = await query(
    `UPDATE users SET
       bio = COALESCE($2, bio),
       avatar_url = COALESCE($3, avatar_url),
       name = COALESCE($4, name),
       handle = COALESCE($5, handle),
       account_type = COALESCE($6, account_type)
     WHERE id = $1 RETURNING *`,
    [userId, bio ?? null, avatarUrl ?? null, name ?? null, nextHandle, nextAccountType]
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
    postsForUser(userId, viewerId),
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

export async function searchUsers(q, viewerId, accountType = "all") {
  const nextType = String(accountType ?? "all").trim().toLowerCase();
  if (!["all", "influencer", "brand"].includes(nextType)) {
    throw httpError(400, "type must be 'all', 'influencer', or 'brand'.");
  }
  const { rows } = await query(
    `SELECT * FROM users
     WHERE (name ILIKE $1 OR handle ILIKE $1 OR email ILIKE $1) AND id <> $2
       AND ($3 = 'all' OR account_type = $3 OR account_type = 'both')
     ORDER BY name LIMIT 20`,
    [`%${q}%`, viewerId, nextType]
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

// ---------- reactions ----------

export const REACTION_KINDS = ["like", "heart", "sad"];

function emptyReactions() {
  return { reactions: { like: 0, heart: 0, sad: 0 }, myReaction: null };
}

/** Batch-load reaction counts, the viewer's own reaction, and comment counts. */
async function reactionsFor(postIds, viewerId) {
  const map = new Map(postIds.map((id) => [id, { ...emptyReactions(), commentCount: 0 }]));
  if (postIds.length === 0) return map;
  const [counts, mine, commentCounts] = await Promise.all([
    query(
      `SELECT post_id, kind, count(*)::int AS n FROM reactions WHERE post_id = ANY($1) GROUP BY post_id, kind`,
      [postIds]
    ),
    query(`SELECT post_id, kind FROM reactions WHERE user_id = $2 AND post_id = ANY($1)`, [postIds, viewerId]),
    query(`SELECT post_id, count(*)::int AS n FROM comments WHERE post_id = ANY($1) GROUP BY post_id`, [postIds]),
  ]);
  for (const r of counts.rows) map.get(r.post_id).reactions[r.kind] = r.n;
  for (const r of mine.rows) map.get(r.post_id).myReaction = r.kind;
  for (const r of commentCounts.rows) map.get(r.post_id).commentCount = r.n;
  return map;
}

/**
 * Set, switch, or toggle off the viewer's reaction on a post.
 * Same kind twice removes it; a different kind replaces it.
 */
export async function react(userId, postId, kind) {
  if (!REACTION_KINDS.includes(kind)) {
    throw httpError(400, `kind must be one of: ${REACTION_KINDS.join(", ")}.`);
  }
  if (!UUID_RE.test(postId ?? "")) throw httpError(404, "Post not found.");
  const { rows: post } = await query(`SELECT id FROM posts WHERE id = $1`, [postId]);
  if (!post[0]) throw httpError(404, "Post not found.");

  const { rows: existing } = await query(
    `SELECT kind FROM reactions WHERE post_id = $1 AND user_id = $2`,
    [postId, userId]
  );
  if (existing[0]?.kind === kind) {
    await query(`DELETE FROM reactions WHERE post_id = $1 AND user_id = $2`, [postId, userId]);
  } else {
    await query(
      `INSERT INTO reactions (post_id, user_id, kind) VALUES ($1, $2, $3)
       ON CONFLICT (post_id, user_id) DO UPDATE SET kind = EXCLUDED.kind, created_at = now()`,
      [postId, userId, kind]
    );
  }
  return (await reactionsFor([postId], userId)).get(postId);
}

// ---------- posts ----------

const POST_SELECT = `
  SELECT p.*, u.name, u.handle, u.email, u.bio, u.avatar_url, u.created_at AS user_created_at
  FROM posts p JOIN users u ON u.id = p.user_id`;

function postRow(row, viewerId) {
  return {
    id: row.id,
    imageUrl: row.image_url,
    mediaType: /\.(?:mp4|mov|webm)(?:[?#]|$)/i.test(row.image_url) ? "video" : "image",
    caption: row.caption,
    overlays: row.overlays ?? null,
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

export async function createPost(userId, { imageUrl, caption, stickers, textLayers }) {
  if (!imageUrl) throw httpError(400, "imageUrl is required.");
  const cleanedStickers = cleanStickers(stickers);
  const cleanedTexts = cleanTextLayers(textLayers);
  const overlays =
    cleanedStickers.length > 0 || cleanedTexts.length > 0
      ? { stickers: cleanedStickers, texts: cleanedTexts }
      : null;
  const { rows } = await query(
    `INSERT INTO posts (id, user_id, image_url, caption, overlays) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [randomUUID(), userId, imageUrl, (caption ?? "").trim(), overlays ? JSON.stringify(overlays) : null]
  );
  const { rows: full } = await query(`${POST_SELECT} WHERE p.id = $1`, [rows[0].id]);
  return { ...postRow(full[0], userId), ...emptyReactions(), commentCount: 0 };
}

export async function deletePost(userId, postId) {
  const { rows } = await query(`DELETE FROM posts WHERE id = $1 AND user_id = $2 RETURNING id`, [postId, userId]);
  if (!rows[0]) throw httpError(404, "Post not found.");
}

/**
 * Feed, newest first. scope "all" = everyone; scope "following" = people the
 * viewer follows plus their own posts.
 */
export async function feed(viewerId, { limit = 50, scope = "all" } = {}) {
  const base =
    scope === "following"
      ? `${POST_SELECT}
         WHERE p.user_id IN (SELECT followee_id FROM follows WHERE follower_id = $2 UNION SELECT $2)
         ORDER BY p.created_at DESC LIMIT $1`
      : `${POST_SELECT} ORDER BY p.created_at DESC LIMIT $1`;
  const params = scope === "following" ? [limit, viewerId] : [limit];
  const { rows } = await query(base, params);
  const [followedRes, rx] = await Promise.all([
    query(`SELECT followee_id FROM follows WHERE follower_id = $1`, [viewerId]),
    reactionsFor(rows.map((r) => r.id), viewerId),
  ]);
  const followedIds = new Set(followedRes.rows.map((r) => r.followee_id));
  return rows.map((r) => ({
    ...postRow(r, viewerId),
    ...rx.get(r.id),
    isFollowing: followedIds.has(r.user_id),
  }));
}

export async function postsForUser(userId, viewerId = userId) {
  const { rows } = await query(`${POST_SELECT} WHERE p.user_id = $1 ORDER BY p.created_at DESC`, [userId]);
  const rx = await reactionsFor(rows.map((r) => r.id), viewerId);
  return rows.map((r) => ({ ...postRow(r, viewerId), ...rx.get(r.id) }));
}

// ---------- comments ----------

const COMMENT_SELECT = `
  SELECT c.*, u.name, u.handle, u.email, u.bio, u.avatar_url, u.created_at AS user_created_at
  FROM comments c JOIN users u ON u.id = c.user_id`;

function commentRow(row, viewerId) {
  return {
    id: row.id,
    postId: row.post_id,
    body: row.body,
    mine: row.user_id === viewerId,
    createdAt: row.created_at.toISOString(),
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

export async function addComment(userId, postId, body) {
  if (!UUID_RE.test(postId ?? "")) throw httpError(404, "Post not found.");
  if (!body || !body.trim()) throw httpError(400, "Comment can't be empty.");
  const { rows: post } = await query(`SELECT id FROM posts WHERE id = $1`, [postId]);
  if (!post[0]) throw httpError(404, "Post not found.");
  const { rows } = await query(
    `INSERT INTO comments (id, post_id, user_id, body) VALUES ($1, $2, $3, $4) RETURNING id`,
    [randomUUID(), postId, userId, body.trim().slice(0, 1000)]
  );
  const { rows: full } = await query(`${COMMENT_SELECT} WHERE c.id = $1`, [rows[0].id]);
  return commentRow(full[0], userId);
}

export async function commentsForPost(postId, viewerId) {
  if (!UUID_RE.test(postId ?? "")) throw httpError(404, "Post not found.");
  const { rows } = await query(`${COMMENT_SELECT} WHERE c.post_id = $1 ORDER BY c.created_at ASC`, [postId]);
  return rows.map((r) => commentRow(r, viewerId));
}

export async function deleteComment(userId, commentId) {
  const { rows } = await query(
    `DELETE FROM comments WHERE id = $1 AND user_id = $2 RETURNING id`,
    [commentId, userId]
  );
  if (!rows[0]) throw httpError(404, "Comment not found.");
}

// ---------- stories (24-hour) ----------

const MUSIC_STYLES = ["card", "pill", "hidden"];
const TEXT_STYLES = ["classic", "bar", "accent", "neon", "mono", "serif"];

const clamp = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(n, lo), hi) : dflt;
};

function cleanTextLayer(t) {
  if (!t || typeof t !== "object" || typeof t.text !== "string" || !t.text.trim()) return null;
  return {
    text: t.text.trim().slice(0, 150),
    style: TEXT_STYLES.includes(t.style) ? t.style : "classic",
    x: clamp(t.x, 0, 0.95, 0.1),
    y: clamp(t.y, 0, 0.95, 0.4),
    scale: clamp(t.scale, 0.3, 4, 1),
    rotate: clamp(t.rotate, -180, 180, 0),
  };
}

export function cleanTextLayers(layers) {
  if (!Array.isArray(layers)) return [];
  return layers.slice(0, 8).map(cleanTextLayer).filter(Boolean);
}

export function cleanStickers(stickers) {
  if (!Array.isArray(stickers)) return [];
  return stickers
    .slice(0, 20)
    .filter((s) => s && typeof s.emoji === "string")
    .map((s) => ({
      emoji: String(s.emoji).slice(0, 8),
      x: clamp(s.x, 0, 1, 0.5),
      y: clamp(s.y, 0, 1, 0.5),
    }));
}

function legacyOverlayToLayer(t) {
  const layer = cleanTextLayer(t);
  return layer ? [layer] : [];
}

function storyRow(row, viewerId, viewCount = 0) {
  return {
    id: row.id,
    mediaUrl: row.media_url,
    mediaType: row.media_type,
    caption: row.caption,
    stickers: row.stickers ?? [],
    music: row.music,
    track: row.track ?? null,
    musicStyle: MUSIC_STYLES.includes(row.music_style) ? row.music_style : "card",
    textLayers: row.text_layers ?? (row.text_overlay ? legacyOverlayToLayer(row.text_overlay) : []),
    mine: row.user_id === viewerId,
    viewCount,
    createdAt: row.created_at.toISOString(),
  };
}

async function viewCountsFor(storyIds) {
  const map = new Map();
  if (storyIds.length === 0) return map;
  const { rows } = await query(
    `SELECT story_id, count(*)::int AS n FROM story_views WHERE story_id = ANY($1) GROUP BY story_id`,
    [storyIds]
  );
  for (const r of rows) map.set(r.story_id, r.n);
  return map;
}

export async function createStory(
  userId,
  { mediaBase64, caption, stickers, music, track, musicStyle, textOverlay, textLayers }
) {
  const saved = await saveMedia(mediaBase64);
  const layers = cleanTextLayers(
    Array.isArray(textLayers) && textLayers.length > 0 ? textLayers : textOverlay ? [textOverlay] : []
  );
  const musicText = track?.title
    ? `${String(track.title).slice(0, 80)} · ${String(track.artist ?? "").slice(0, 60)}`
    : music && String(music).trim()
    ? String(music).trim().slice(0, 100)
    : null;
  const { rows } = await query(
    `INSERT INTO stories (id, user_id, media_url, media_type, caption, stickers, music, track, music_style, text_layers)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [
      randomUUID(),
      userId,
      saved.url,
      saved.mediaType,
      (caption ?? "").trim().slice(0, 200),
      JSON.stringify(cleanStickers(stickers)),
      musicText,
      track ? JSON.stringify(track) : null,
      MUSIC_STYLES.includes(musicStyle) ? musicStyle : "card",
      JSON.stringify(layers),
    ]
  );
  return storyRow(rows[0], userId);
}

const STORY_SELECT = `
  SELECT s.*, u.name, u.handle, u.email, u.bio, u.avatar_url, u.created_at AS user_created_at
  FROM stories s JOIN users u ON u.id = s.user_id
  WHERE s.created_at > now() - interval '24 hours'`;

/** Active stories grouped by user — the viewer's own group first, then most recent. */
export async function storiesFeed(viewerId) {
  const { rows } = await query(`${STORY_SELECT} ORDER BY s.user_id, s.created_at ASC`);
  const counts = await viewCountsFor(rows.map((r) => r.id));
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.user_id)) {
      groups.set(row.user_id, {
        user: publicUser({
          id: row.user_id,
          name: row.name,
          handle: row.handle,
          email: row.email,
          bio: row.bio,
          avatarUrl: row.avatar_url,
          createdAt: row.user_created_at.toISOString(),
        }),
        stories: [],
      });
    }
    groups.get(row.user_id).stories.push(storyRow(row, viewerId, counts.get(row.id) ?? 0));
  }
  const list = [...groups.values()].sort(
    (a, b) =>
      b.stories[b.stories.length - 1].createdAt.localeCompare(a.stories[a.stories.length - 1].createdAt)
  );
  const mineIdx = list.findIndex((g) => g.user.id === viewerId);
  if (mineIdx > 0) list.unshift(list.splice(mineIdx, 1)[0]);
  return list;
}

export async function storiesForUser(userId, viewerId) {
  if (!UUID_RE.test(userId ?? "")) return [];
  const { rows } = await query(`${STORY_SELECT} AND s.user_id = $1 ORDER BY s.created_at ASC`, [userId]);
  const counts = await viewCountsFor(rows.map((r) => r.id));
  return rows.map((r) => storyRow(r, viewerId, counts.get(r.id) ?? 0));
}

/** Record that the viewer watched a story (idempotent; own views don't count). */
export async function recordStoryView(storyId, viewerId) {
  if (!UUID_RE.test(storyId ?? "")) throw httpError(404, "Story not found.");
  const { rows } = await query(
    `SELECT user_id FROM stories WHERE id = $1 AND created_at > now() - interval '24 hours'`,
    [storyId]
  );
  if (!rows[0]) throw httpError(404, "Story not found.");
  if (rows[0].user_id === viewerId) return;
  await query(
    `INSERT INTO story_views (story_id, viewer_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [storyId, viewerId]
  );
}

/** Who watched — owner only. */
export async function storyViewers(storyId, ownerId) {
  if (!UUID_RE.test(storyId ?? "")) throw httpError(404, "Story not found.");
  const { rows: story } = await query(`SELECT user_id FROM stories WHERE id = $1`, [storyId]);
  if (!story[0]) throw httpError(404, "Story not found.");
  if (story[0].user_id !== ownerId) throw httpError(403, "Only the story owner can see views.");
  const { rows } = await query(
    `SELECT v.created_at AS viewed_at, u.id, u.name, u.handle, u.email, u.bio, u.avatar_url, u.created_at
     FROM story_views v JOIN users u ON u.id = v.viewer_id
     WHERE v.story_id = $1 ORDER BY v.created_at DESC`,
    [storyId]
  );
  return rows.map((r) => ({
    user: publicUser({
      id: r.id,
      name: r.name,
      handle: r.handle,
      email: r.email,
      bio: r.bio,
      avatarUrl: r.avatar_url,
      createdAt: r.created_at.toISOString(),
    }),
    viewedAt: r.viewed_at.toISOString(),
  }));
}

export async function getStoryOwner(storyId) {
  if (!UUID_RE.test(storyId ?? "")) throw httpError(404, "Story not found.");
  const { rows } = await query(
    `SELECT user_id FROM stories WHERE id = $1 AND created_at > now() - interval '24 hours'`,
    [storyId]
  );
  if (!rows[0]) throw httpError(404, "Story not found.");
  return rows[0].user_id;
}

export async function deleteStory(userId, storyId) {
  const { rows } = await query(`DELETE FROM stories WHERE id = $1 AND user_id = $2 RETURNING id`, [
    storyId,
    userId,
  ]);
  if (!rows[0]) throw httpError(404, "Story not found.");
}

// ---------- messages ----------

export async function sendMessage(
  senderId,
  recipientId,
  body,
  storyId = null,
  mediaBase64 = null,
  mediaUrl = null,
  mediaType = null
) {
  if (!UUID_RE.test(recipientId ?? "") || recipientId === senderId) {
    throw httpError(400, "Pick someone else to message.");
  }
  const text = typeof body === "string" ? body.trim() : "";
  const uploaded = mediaBase64 ? await saveMedia(mediaBase64) : null;
  const linked =
    !uploaded && typeof mediaUrl === "string" && mediaUrl.trim()
      ? (() => {
          const cleanUrl = mediaUrl.trim().slice(0, 500);
          if (!/^https:\/\//.test(cleanUrl)) throw httpError(400, "mediaUrl must be an https URL.");
          const mt = mediaType === "video" ? "video" : mediaType === "gif" ? "gif" : "image";
          return { url: cleanUrl, mediaType: mt };
        })()
      : null;
  const media = uploaded ?? linked;
  if (!text && !media) throw httpError(400, "Message can't be empty.");
  if (!(await getUser(recipientId))) throw httpError(404, "User not found.");
  const { rows } = await query(
    `INSERT INTO messages (id, sender_id, recipient_id, body, story_id, media_url, media_type)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [randomUUID(), senderId, recipientId, text.slice(0, 2000), storyId, media?.url ?? null, media?.mediaType ?? null]
  );
  await markConversationRead(senderId, recipientId);
  const { rows: full } = await query(
    `SELECT m.*, s.media_url AS story_media_url, s.media_type AS story_media_type
     FROM messages m LEFT JOIN stories s ON s.id = m.story_id WHERE m.id = $1`,
    [rows[0].id]
  );
  return messageRow(full[0], senderId);
}

async function markConversationRead(userId, peerId) {
  await query(
    `INSERT INTO message_reads (user_id, peer_id, last_read_at)
     VALUES ($1, $2, now())
     ON CONFLICT (user_id, peer_id)
     DO UPDATE SET last_read_at = EXCLUDED.last_read_at`,
    [userId, peerId]
  );
}

function messageRow(row, viewerId) {
  return {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    body: row.body,
    mine: row.sender_id === viewerId,
    media: row.media_url
      ? {
          url: row.media_url,
          type: row.media_type === "video" ? "video" : row.media_type === "gif" ? "gif" : "image",
        }
      : null,
    story: row.story_id && row.story_media_url
      ? { id: row.story_id, mediaUrl: row.story_media_url, mediaType: row.story_media_type }
      : null,
    createdAt: row.created_at.toISOString(),
  };
}

function callJoinUrl(room, type) {
  const providerBase = (process.env.CALL_JOIN_BASE_URL || "https://meet.jit.si").trim().replace(/\/+$/g, "");
  const safeRoom = encodeURIComponent(room.toLowerCase());
  const config =
    type === "voice"
      ? "#config.prejoinPageEnabled=false&config.startWithAudioMuted=false&config.startWithVideoMuted=true"
      : "#config.prejoinPageEnabled=false";
  return `${providerBase}/${safeRoom}${config}`;
}

function callRow(row) {
  return {
    id: row.id,
    callerId: row.caller_id,
    calleeId: row.callee_id,
    room: row.room,
    type: row.type,
    status: row.status,
    provider: row.provider,
    joinUrl: row.join_url,
    createdAt: row.created_at.toISOString(),
    joinedAt: row.joined_at ? row.joined_at.toISOString() : null,
    endedAt: row.ended_at ? row.ended_at.toISOString() : null,
  };
}

export async function startCall(callerId, calleeId, type) {
  if (!UUID_RE.test(calleeId ?? "") || calleeId === callerId) {
    throw httpError(400, "Pick someone else to call.");
  }
  if (!CHAT_CALL_TYPE.has(type)) {
    throw httpError(400, "Call type must be voice or video.");
  }
  if (!(await getUser(calleeId))) throw httpError(404, "User not found.");
  const room = `oc-${callerId.slice(0, 6)}-${calleeId.slice(0, 6)}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const joinUrl = callJoinUrl(room, type);
  const provider = process.env.CALL_PROVIDER?.trim() || "jitsi";
  const { rows } = await query(
    `INSERT INTO calls (id, caller_id, callee_id, room, type, status, provider, join_url)
     VALUES ($1, $2, $3, $4, $5, 'ringing', $6, $7)
     RETURNING *`,
    [randomUUID(), callerId, calleeId, room, type, provider, joinUrl]
  );
  return callRow(rows[0]);
}

export async function joinCall(callId, userId) {
  if (!UUID_RE.test(callId ?? "")) throw httpError(400, "Invalid call id.");
  const { rows } = await query(`SELECT * FROM calls WHERE id = $1`, [callId]);
  const row = rows[0];
  if (!row) throw httpError(404, "Call not found.");
  if (row.caller_id !== userId && row.callee_id !== userId) {
    throw httpError(403, "You are not part of this call.");
  }
  if (row.status === "ended" || row.status === "missed") {
    throw httpError(409, "This call has already ended.");
  }
  const { rows: updated } = await query(
    `UPDATE calls
     SET status = CASE WHEN status = 'ringing' THEN 'joined' ELSE status END,
         joined_at = COALESCE(joined_at, now())
     WHERE id = $1
     RETURNING *`,
    [callId]
  );
  return callRow(updated[0]);
}

export async function endCall(callId, userId, status = "ended") {
  if (!UUID_RE.test(callId ?? "")) throw httpError(400, "Invalid call id.");
  if (status !== "ended" && status !== "missed") throw httpError(400, "Invalid call status.");
  const { rows } = await query(`SELECT * FROM calls WHERE id = $1`, [callId]);
  const row = rows[0];
  if (!row) throw httpError(404, "Call not found.");
  if (row.caller_id !== userId && row.callee_id !== userId) {
    throw httpError(403, "You are not part of this call.");
  }
  const { rows: updated } = await query(
    `UPDATE calls
     SET status = $2, ended_at = COALESCE(ended_at, now())
     WHERE id = $1
     RETURNING *`,
    [callId, status]
  );
  return callRow(updated[0]);
}

export async function thread(userId, otherId, { limit = 100 } = {}) {
  if (!UUID_RE.test(otherId ?? "") || otherId === userId) throw httpError(400, "Invalid chat user.");
  if (!(await getUser(otherId))) throw httpError(404, "User not found.");
  await markConversationRead(userId, otherId);
  const { rows } = await query(
    `SELECT m.*, s.media_url AS story_media_url, s.media_type AS story_media_type
     FROM messages m LEFT JOIN stories s ON s.id = m.story_id
     WHERE (m.sender_id = $1 AND m.recipient_id = $2) OR (m.sender_id = $2 AND m.recipient_id = $1)
     ORDER BY m.created_at ASC LIMIT $3`,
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
  const { rows: unreadRows } = await query(
    `SELECT m.sender_id AS peer_id, count(*)::int AS unread_count
     FROM messages m
     LEFT JOIN message_reads r ON r.user_id = $1 AND r.peer_id = m.sender_id
     WHERE m.recipient_id = $1
       AND m.created_at > COALESCE(r.last_read_at, to_timestamp(0))
     GROUP BY m.sender_id`,
    [userId]
  );
  const unreadByPeer = new Map(unreadRows.map((r) => [r.peer_id, r.unread_count]));

  const result = await Promise.all(
    rows.map(async (row) => ({
      user: publicUser(await getUser(row.other_id)),
      lastMessage: messageRow(row, userId),
      unreadCount: unreadByPeer.get(row.other_id) ?? 0,
    }))
  );
  return result.sort((a, b) => b.lastMessage.createdAt.localeCompare(a.lastMessage.createdAt));
}
