"use client";

import { useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { absUrl, api, money, type BuyTicketResult, type OCEvent, session } from "@/lib/api";
import { CheckoutModal } from "./checkout";

/** Self-contained event card: buy (wallet or Stripe), view QR ticket, host note. */
export function EventCard({
  event,
  onChanged,
  onError,
}: {
  event: OCEvent;
  onChanged: (ev: OCEvent) => void;
  onError: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [showTicket, setShowTicket] = useState(false);
  const [checkout, setCheckout] = useState<{ clientSecret: string; publishableKey: string; result: BuyTicketResult } | null>(null);

  async function buy() {
    const token = session.token;
    if (!token) return;
    setBusy(true);
    try {
      const res = await api.buyTicket(token, event.id);
      if (res.paid) {
        onChanged(res.event);
        setShowTicket(true);
      } else if (res.clientSecret && res.publishableKey) {
        setCheckout({ clientSecret: res.clientSecret, publishableKey: res.publishableKey, result: res });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not buy the ticket.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(res: BuyTicketResult) {
    const token = session.token;
    if (!token) return;
    try {
      const confirmed = await api.confirmTicket(token, res.ticket.id);
      onChanged(confirmed.event);
      setShowTicket(true);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Payment confirmation failed.");
    }
    setCheckout(null);
  }

  const ticket = event.myTicket;

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/5">
      <p className="border-b border-white/10 bg-emerald-400/10 px-4 py-1.5 text-[11px] font-black tracking-widest text-emerald-300">
        🎟️ EVENT
      </p>
      {event.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={absUrl(event.imageUrl) ?? ""} alt={event.title} className="max-h-80 w-full object-cover" />
      )}
      <div className="p-4">
        <h3 className="text-lg font-bold text-white">{event.title}</h3>
        <Link href={`/app/u/${event.host.id}`} className="text-sm text-zinc-400 hover:text-white">
          Hosted by @{event.host.handle}
        </Link>
        <p className="mt-1 text-sm text-zinc-400">
          {new Date(event.startsAt).toLocaleString()}
          {event.location ? ` · ${event.location}` : ""}
        </p>
        <p className="mt-2 font-bold text-emerald-400">
          {money(event.priceCents)} presale in-app
          {event.gatePriceCents ? ` · ${money(event.gatePriceCents)} at the gate` : ""}
        </p>
        <p className="text-sm text-zinc-500">
          {event.sold} going
          {event.capacity ? ` · ${Math.max(event.capacity - event.sold, 0)} spots left` : ""}
        </p>
        <div className="mt-3">
          {event.isHost ? (
            <p className="rounded-lg bg-white/5 px-4 py-2.5 text-sm text-zinc-400">
              You&apos;re hosting — scan tickets at the door with the mobile app.
            </p>
          ) : ticket && ticket.status !== "pending" ? (
            <button
              onClick={() => setShowTicket(true)}
              className="w-full rounded-xl border border-emerald-400/50 px-4 py-2.5 font-bold text-emerald-300 transition hover:bg-emerald-400/10"
            >
              {ticket.status === "redeemed" ? "Scanned in ✓ · View ticket" : "View my ticket 🎟️"}
            </button>
          ) : event.soldOut ? (
            <p className="rounded-lg bg-white/5 px-4 py-2.5 text-center text-sm font-bold text-zinc-500">Sold out</p>
          ) : (
            <button
              onClick={buy}
              disabled={busy}
              className="w-full rounded-xl bg-emerald-400 px-4 py-2.5 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
            >
              {busy ? "Processing…" : `Buy ticket · ${money(event.priceCents)}`}
            </button>
          )}
        </div>
      </div>

      {showTicket && ticket?.qrToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6" onClick={() => setShowTicket(false)}>
          <div
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-zinc-900 p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-white">🎟️ {event.title}</h3>
            <p className="mt-1 text-sm text-zinc-400">
              {new Date(event.startsAt).toLocaleString()}
              {event.location ? ` · ${event.location}` : ""}
            </p>
            {ticket.status === "redeemed" ? (
              <p className="my-10 text-emerald-400">
                <span className="block text-4xl">✓</span>
                <span className="font-bold">Scanned in</span>
              </p>
            ) : (
              <div className="mx-auto my-5 w-fit rounded-2xl bg-white p-4">
                <QRCodeSVG value={JSON.stringify({ eventId: event.id, token: ticket.qrToken })} size={200} />
              </div>
            )}
            <p className="text-sm text-zinc-500">Paid {money(ticket.priceCents)} · show this at the door</p>
            <button
              onClick={() => setShowTicket(false)}
              className="mt-5 w-full rounded-xl border border-white/15 py-2.5 text-zinc-300 transition hover:bg-white/5"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {checkout && (
        <CheckoutModal
          clientSecret={checkout.clientSecret}
          publishableKey={checkout.publishableKey}
          amountCents={checkout.result.ticket.priceCents}
          title={`Ticket · ${event.title}`}
          onSuccess={() => confirm(checkout.result)}
          onClose={() => setCheckout(null)}
        />
      )}
    </div>
  );
}
