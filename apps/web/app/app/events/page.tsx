"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type OCEvent } from "@/lib/api";
import { AppShell, ErrorNote, Spinner, useAuth } from "@/components/app-shell";
import { EventCard } from "@/components/event-card";

export default function EventsPage() {
  const { user, token, loading } = useAuth();
  const [events, setEvents] = useState<OCEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const { events } = await api.events(token);
      setEvents(events);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load events.");
    }
  }, [token]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <AppShell user={user}>
      {loading ? (
        <Spinner />
      ) : (
        <div className="mx-auto max-w-xl">
          <h1 className="text-3xl font-bold text-white">
            Events <span className="text-emerald-400">🎟️</span>
          </h1>
          <p className="mt-1 text-zinc-400">
            Buy presale in the app — cheaper than the gate, and your QR ticket gets you in.
          </p>
          <ErrorNote message={error} />
          <div className="mt-8 space-y-6">
            {events.length === 0 && (
              <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center text-zinc-500">
                No upcoming events yet. Host one from the mobile app!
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
        </div>
      )}
    </AppShell>
  );
}
