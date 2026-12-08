"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type OCEvent } from "@/lib/api";
import { AppShell, ErrorNote, Spinner, useAuth } from "@/components/app-shell";
import { EventCard } from "@/components/event-card";

export default function EventsPage() {
  const { user, token, loading } = useAuth();
  const [events, setEvents] = useState<OCEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    startsAt: "",
    location: "",
    price: "",
    gatePrice: "",
    tickets: "",
  });

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const { events } = await api.events(token);
      setEvents(events);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load events.");
    }
  }, [token]);

  async function createEvent() {
    if (!token) return;
    const priceValue = Number(form.price);
    const gatePriceValue = form.gatePrice.trim() ? Number(form.gatePrice) : null;
    const ticketValue = Number(form.tickets);
    const starts = new Date(form.startsAt);
    if (!form.title.trim()) {
      setError("Event title is required.");
      return;
    }
    if (Number.isNaN(starts.getTime())) {
      setError("Choose a valid date and time.");
      return;
    }
    if (!Number.isFinite(priceValue) || priceValue <= 0) {
      setError("Ticket price must be greater than 0.");
      return;
    }
    if (gatePriceValue !== null && (!Number.isFinite(gatePriceValue) || gatePriceValue <= 0)) {
      setError("Gate price must be greater than 0.");
      return;
    }
    if (!Number.isInteger(ticketValue) || ticketValue <= 0) {
      setError("Set how many tickets are available.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await api.createEvent(token, {
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        startsAt: starts.toISOString(),
        location: form.location.trim() || undefined,
        priceCents: Math.round(priceValue * 100),
        gatePriceCents: gatePriceValue != null ? Math.round(gatePriceValue * 100) : null,
        capacity: ticketValue,
      });
      setComposerOpen(false);
      setForm({ title: "", description: "", startsAt: "", location: "", price: "", gatePrice: "", tickets: "" });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create event.");
    } finally {
      setCreating(false);
    }
  }

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <AppShell user={user}>
      {loading ? (
        <Spinner />
      ) : (
        <div className="mx-auto max-w-xl">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-3xl font-bold text-white">
              Events <span className="text-emerald-400">🎟️</span>
            </h1>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="grid h-10 w-10 place-items-center rounded-full bg-emerald-400 text-zinc-950 transition hover:bg-emerald-300"
              aria-label="Create event"
              title="Create event"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </div>
          <p className="mt-1 text-zinc-400">
            Buy presale in the app — cheaper than the gate, and your QR ticket gets you in.
          </p>
          <ErrorNote message={error} />
          <div className="mt-8 space-y-6">
            {events.length === 0 && (
              <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center text-zinc-500">
                No upcoming events yet. Tap + to host one.
              </div>
            )}
            {events.map((ev) => (
              <EventCard
                key={ev.id}
                event={ev}
                onChanged={(updated) => setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))}
                onError={setError}
              />
            ))}
          </div>

          {composerOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6" onClick={() => !creating && setComposerOpen(false)}>
              <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-zinc-900 p-6" onClick={(e) => e.stopPropagation()}>
                <h2 className="text-xl font-bold text-white">Host a new event</h2>
                <p className="mt-1 text-sm text-zinc-400">Set ticket price and total tickets available.</p>
                <div className="mt-4 space-y-3">
                  <input
                    value={form.title}
                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="Event title"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                  />
                  <input
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(e) => setForm((prev) => ({ ...prev, startsAt: e.target.value }))}
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white outline-none focus:border-emerald-400/60"
                  />
                  <input
                    value={form.location}
                    onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                    placeholder="Location"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                  />
                  <div className="grid grid-cols-3 gap-3">
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      value={form.price}
                      onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
                      placeholder="Ticket price ($)"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                    />
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      value={form.gatePrice}
                      onChange={(e) => setForm((prev) => ({ ...prev, gatePrice: e.target.value }))}
                      placeholder="Gate price ($)"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                    />
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={form.tickets}
                      onChange={(e) => setForm((prev) => ({ ...prev, tickets: e.target.value }))}
                      placeholder="Tickets available"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                    />
                  </div>
                  <textarea
                    value={form.description}
                    onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                    rows={3}
                    placeholder="Description (optional)"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                  />
                </div>
                <div className="mt-5 flex gap-3">
                  <button
                    type="button"
                    onClick={createEvent}
                    disabled={creating}
                    className="flex-1 rounded-xl bg-emerald-400 py-2.5 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
                  >
                    {creating ? "Creating…" : "Create event"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    disabled={creating}
                    className="rounded-xl border border-white/15 px-5 py-2.5 text-zinc-300 transition hover:bg-white/5 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
