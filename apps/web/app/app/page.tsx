"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { absUrl, api, money, type BuyTicketResult, type OCEvent, type Post } from "@/lib/api";
import { AppShell, ErrorNote, Spinner, useAuth } from "@/components/app-shell";
import { PostCard } from "@/components/post-card";
import { CheckoutModal } from "@/components/checkout";

export default function AppFeedPage() {
  const { user, token, loading } = useAuth();
  const [scope, setScope] = useState<"all" | "following">("all");
  const [posts, setPosts] = useState<Post[]>([]);
  const [events, setEvents] = useState<OCEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ticketFor, setTicketFor] = useState<OCEvent | null>(null);
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<{ clientSecret: string; publishableKey: string; result: BuyTicketResult } | null>(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const [{ posts }, { events }] = await Promise.all([api.feed(token, scope), api.events(token)]);
      setPosts(posts);
      setEvents(events);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the feed.");
    }
  }, [token, scope]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function applyEvent(updated: OCEvent) {
    setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  }

  async function buyTicket(ev: OCEvent) {
    if (!token) return;
    setBuyingId(ev.id);
    try {
      const res = await api.buyTicket(token, ev.id);
      if (res.paid) {
        applyEvent(res.event);
        setTicketFor(res.event);
      } else if (res.clientSecret && res.publishableKey) {
        setCheckout({ clientSecret: res.clientSecret, publishableKey: res.publishableKey, result: res });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not buy the ticket.");
    } finally {
      setBuyingId(null);
    }
  }

  async function confirmTicket(res: BuyTicketResult) {
    if (!token) return;
    try {
      const confirmed = await api.confirmTicket(token, res.ticket.id);
      applyEvent(confirmed.event);
      setTicketFor(confirmed.event);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment confirmation failed.");
    }
    setCheckout(null);
  }

  return (
    <AppShell user={user}>
      {loading ? (
        <Spinner />
      ) : (
        <div className="mx-auto max-w-xl">
          <div className="mb-6 flex gap-2">
            {(["all", "following"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setScope(s)}
                className={`rounded-full border px-4 py-1.5 text-sm font-bold transition ${
                  scope === s
                    ? "border-emerald-400 bg-emerald-400 text-zinc-950"
                    : "border-white/15 text-zinc-400 hover:text-white"
                }`}
              >
                {s === "all" ? "For you" : "Following"}
              </button>
            ))}
          </div>

          <ErrorNote message={error} />

          {events.length > 0 && (
            <section className="mb-8 space-y-4">
              <h2 className="text-lg font-bold text-white">🎟️ Upcoming events</h2>
              {events.map((ev) => (
                <div key={ev.id} className="overflow-hidden rounded-2xl border border-white/10 bg-white/5">
                  {ev.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={absUrl(ev.imageUrl) ?? ""} alt={ev.title} className="max-h-80 w-full object-cover" />
                  )}
                  <div className="p-4">
                    <h3 className="text-lg font-bold text-white">{ev.title}</h3>
                    <Link href={`/app/u/${ev.host.id}`} className="text-sm text-zinc-400 hover:text-white">
                      Hosted by {ev.host.name}
                    </Link>
                    <p className="mt-1 text-sm text-zinc-400">
                      {new Date(ev.startsAt).toLocaleString()}
                      {ev.location ? ` · ${ev.location}` : ""}
                    </p>
                    <p className="mt-2 font-bold text-emerald-400">
                      {money(ev.priceCents)} presale in-app
                      {ev.gatePriceCents ? ` · ${money(ev.gatePriceCents)} at the gate` : ""}
                    </p>
                    <p className="text-sm text-zinc-500">
                      {ev.sold} going
                      {ev.capacity ? ` · ${Math.max(ev.capacity - ev.sold, 0)} spots left` : ""}
                    </p>
                    <div className="mt-3">
                      {ev.isHost ? (
                        <p className="rounded-lg bg-white/5 px-4 py-2.5 text-sm text-zinc-400">
                          You&apos;re hosting — scan tickets at the door with the mobile app.
                        </p>
                      ) : ev.myTicket && ev.myTicket.status !== "pending" ? (
                        <button
                          onClick={() => setTicketFor(ev)}
                          className="w-full rounded-xl border border-emerald-400/50 px-4 py-2.5 font-bold text-emerald-300 transition hover:bg-emerald-400/10"
                        >
                          {ev.myTicket.status === "redeemed" ? "Scanned in ✓ · View ticket" : "View my ticket 🎟️"}
                        </button>
                      ) : ev.soldOut ? (
                        <p className="rounded-lg bg-white/5 px-4 py-2.5 text-center text-sm font-bold text-zinc-500">
                          Sold out
                        </p>
                      ) : (
                        <button
                          onClick={() => buyTicket(ev)}
                          disabled={buyingId === ev.id}
                          className="w-full rounded-xl bg-emerald-400 px-4 py-2.5 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
                        >
                          {buyingId === ev.id ? "Processing…" : `Buy ticket · ${money(ev.priceCents)}`}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              <h2 className="pt-2 text-lg font-bold text-white">Latest posts</h2>
            </section>
          )}

          <div className="space-y-6">
            {posts.length === 0 && (
              <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center text-zinc-500">
                {scope === "following"
                  ? "Posts from people you follow show up here."
                  : "Nothing here yet. Share your work from your profile."}
              </div>
            )}
            {posts.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                token={token!}
                onChanged={(updated) => setPosts((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))}
                onError={setError}
              />
            ))}
          </div>
        </div>
      )}

      {/* Ticket QR modal */}
      {ticketFor?.myTicket?.qrToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6" onClick={() => setTicketFor(null)}>
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-zinc-900 p-6 text-center" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white">🎟️ {ticketFor.title}</h3>
            <p className="mt-1 text-sm text-zinc-400">
              {new Date(ticketFor.startsAt).toLocaleString()}
              {ticketFor.location ? ` · ${ticketFor.location}` : ""}
            </p>
            {ticketFor.myTicket.status === "redeemed" ? (
              <p className="my-10 text-emerald-400">
                <span className="block text-4xl">✓</span>
                <span className="font-bold">Scanned in</span>
              </p>
            ) : (
              <div className="mx-auto my-5 w-fit rounded-2xl bg-white p-4">
                <QRCodeSVG
                  value={JSON.stringify({ eventId: ticketFor.id, token: ticketFor.myTicket.qrToken })}
                  size={200}
                />
              </div>
            )}
            <p className="text-sm text-zinc-500">
              Paid {money(ticketFor.myTicket.priceCents)} · show this at the door
            </p>
            <button
              onClick={() => setTicketFor(null)}
              className="mt-5 w-full rounded-xl border border-white/15 py-2.5 text-zinc-300 transition hover:bg-white/5"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Stripe checkout for tickets */}
      {checkout && (
        <CheckoutModal
          clientSecret={checkout.clientSecret}
          publishableKey={checkout.publishableKey}
          amountCents={checkout.result.ticket.priceCents}
          title={`Ticket · ${checkout.result.event.title}`}
          onSuccess={() => confirmTicket(checkout.result)}
          onClose={() => setCheckout(null)}
        />
      )}
    </AppShell>
  );
}
