/**
 * Platform fee One Collab keeps from each released payment.
 */
export function feePct() {
  const pct = Number(process.env.PLATFORM_FEE_PCT ?? 3);
  return Number.isFinite(pct) && pct >= 0 && pct < 100 ? pct : 3;
}

export function feeCents(amountCents) {
  return Math.round((amountCents * feePct()) / 100);
}
