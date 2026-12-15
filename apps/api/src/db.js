import pg from "pg";

let pool = null;

export function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is not set. Start via src/server.js or set it explicitly.");
    }
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  }
  return pool;
}

export function query(text, params) {
  return getPool().query(text, params);
}

/** Run fn inside a transaction with a dedicated client. */
export async function withTx(fn) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function closeDb() {
  await pool?.end();
  pool = null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  handle text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  balance_cents integer NOT NULL DEFAULT 500 CHECK (balance_cents >= 0),
  stripe_account_id text,
  stripe_customer_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS collabs (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  payer_id uuid NOT NULL REFERENCES users(id),
  payee_id uuid NOT NULL REFERENCES users(id),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  deposit_cents integer NOT NULL CHECK (deposit_cents > 0),
  scheduled_at timestamptz NOT NULL,
  location text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'proposed',
  checkins jsonb NOT NULL,
  checkin_tokens jsonb NOT NULL,
  payment jsonb NOT NULL,
  history jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collabs_payer_idx ON collabs (payer_id);
CREATE INDEX IF NOT EXISTS collabs_payee_idx ON collabs (payee_id);

ALTER TABLE users ADD COLUMN IF NOT EXISTS bio text NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id text;

CREATE TABLE IF NOT EXISTS posts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  image_url text NOT NULL,
  caption text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS posts_user_idx ON posts (user_id);
CREATE INDEX IF NOT EXISTS posts_created_idx ON posts (created_at DESC);

CREATE TABLE IF NOT EXISTS reactions (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('like', 'heart', 'sad')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS reactions_post_idx ON reactions (post_id);

CREATE TABLE IF NOT EXISTS comments (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS comments_post_idx ON comments (post_id, created_at);

ALTER TABLE users ADD COLUMN IF NOT EXISTS push_token text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user';
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_type text NOT NULL DEFAULT 'influencer';
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_status text NOT NULL DEFAULT 'not_started';
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_submitted_at timestamptz;
ALTER TABLE collabs ADD COLUMN IF NOT EXISTS dispute jsonb;
ALTER TABLE collabs ADD COLUMN IF NOT EXISTS workflow text NOT NULL DEFAULT 'in_person';
ALTER TABLE collabs ADD COLUMN IF NOT EXISTS campaign jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS events (
  id uuid PRIMARY KEY,
  host_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  image_url text,
  starts_at timestamptz NOT NULL,
  location text NOT NULL DEFAULT '',
  price_cents integer NOT NULL CHECK (price_cents > 0),
  gate_price_cents integer,
  capacity integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS events_starts_idx ON events (starts_at);

CREATE TABLE IF NOT EXISTS tickets (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES users(id),
  price_cents integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  qr_token text NOT NULL,
  payment_intent_id text,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, buyer_id)
);

CREATE INDEX IF NOT EXISTS tickets_event_idx ON tickets (event_id);
CREATE INDEX IF NOT EXISTS tickets_buyer_idx ON tickets (buyer_id);

CREATE TABLE IF NOT EXISTS stories (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  media_url text NOT NULL,
  media_type text NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
  caption text NOT NULL DEFAULT '',
  stickers jsonb NOT NULL DEFAULT '[]',
  music text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stories_user_idx ON stories (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS stories_created_idx ON stories (created_at DESC);

CREATE TABLE IF NOT EXISTS story_views (
  story_id uuid NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, viewer_id)
);

CREATE TABLE IF NOT EXISTS follows (
  follower_id uuid NOT NULL REFERENCES users(id),
  followee_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followee_id)
);

CREATE INDEX IF NOT EXISTS follows_followee_idx ON follows (followee_id);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY,
  sender_id uuid NOT NULL REFERENCES users(id),
  recipient_id uuid NOT NULL REFERENCES users(id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_sender_idx ON messages (sender_id, created_at);
CREATE INDEX IF NOT EXISTS messages_recipient_idx ON messages (recipient_id, created_at);

CREATE TABLE IF NOT EXISTS message_reads (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  peer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, peer_id)
);

CREATE TABLE IF NOT EXISTS calls (
  id uuid PRIMARY KEY,
  caller_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  callee_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room text NOT NULL UNIQUE,
  type text NOT NULL CHECK (type IN ('voice', 'video')),
  status text NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing', 'joined', 'ended', 'missed')),
  provider text NOT NULL DEFAULT 'jitsi',
  join_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz,
  ended_at timestamptz
);

CREATE INDEX IF NOT EXISTS calls_caller_idx ON calls (caller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS calls_callee_idx ON calls (callee_id, created_at DESC);

ALTER TABLE messages ADD COLUMN IF NOT EXISTS story_id uuid REFERENCES stories(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_url text;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_type text;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS track jsonb;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS music_style text NOT NULL DEFAULT 'card';
ALTER TABLE stories ADD COLUMN IF NOT EXISTS text_overlay jsonb;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS text_layers jsonb;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS overlays jsonb;

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('add', 'withdraw')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wallet_tx_user_idx ON wallet_transactions (user_id, created_at DESC);
`;

export async function initSchema() {
  await query(SCHEMA);
}
