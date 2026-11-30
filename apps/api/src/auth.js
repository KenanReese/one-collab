import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

function secret() {
  const s = process.env.JWT_SECRET;
  if (s) return s;
  if (!secret.warned) {
    console.warn("⚠ JWT_SECRET not set — using an insecure dev secret. Set it in apps/api/.env.");
    secret.warned = true;
  }
  return "dev-insecure-secret-change-me";
}

function rounds() {
  const r = Number(process.env.BCRYPT_ROUNDS ?? 10);
  return Number.isInteger(r) && r >= 4 && r <= 15 ? r : 10;
}

export function hashPassword(password) {
  return bcrypt.hash(password, rounds());
}

export function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

export function signToken(userId) {
  return jwt.sign({ sub: userId }, secret(), { expiresIn: "7d" });
}

/** Returns the userId or null — never throws on bad/expired tokens. */
export function verifyToken(token) {
  try {
    return jwt.verify(token, secret()).sub ?? null;
  } catch {
    return null;
  }
}
