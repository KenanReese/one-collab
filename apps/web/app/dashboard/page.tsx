"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  api,
  session,
  money,
  type Collab,
  type User,
  type PaymentsConfig,
  type PayoutStatus,
  ApiError,
} from "@/lib/api";
import { Nav, Footer } from "@/components/chrome";
import { CheckoutModal } from "@/components/checkout";
import { PayoutOnboardingModal } from "@/components/payout-onboarding";

const statusStyles: Record<Collab["status"], string> = {
  proposed: "bg-amber-400/15 text-amber-300 border-amber-400/30",
  accepted: "bg-sky-400/15 text-sky-300 border-sky-400/30",
  funded: "bg-emerald-400/15 text-emerald-300 border-emerald-400/30",
  completed: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  cancelled: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
  disputed: "bg-red-400/15 text-red-300 border-red-400/30",
};

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [collabs, setCollabs] = useState<Collab[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [payConfig, setPayConfig] = useState<PaymentsConfig | null>(null);
  const [payoutStatus, setPayoutStatus] = useState<PayoutStatus | null>(null);
  const [checkout, setCheckout] = useState<{ clientSecret: string; publishableKey: string; collab: Collab } | null>(
    null
  );
  const [onboarding, setOnboarding] = useState(false);

  const refresh = useCallback(async () => {
    const token = session.token;
    if (!token) {
      router.push("/login");
      return;
    }
    try {
      const [{ user }, { collabs }, config, status] = await Promise.all([
        api.me(token),
        api.collabs(token),
        api.paymentsConfig(),
        api.payoutStatus(token),
      ]);
      setUser(user);
      setCollabs(collabs);
      setPayConfig(config);
      setPayoutStatus(status);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        session.clear();
        router.push("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }, [router]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function act(id: string, action: "accept" | "cancel") {
    const token = session.token;
    if (!token) return;
    try {
      await api.action(token, id, action);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  }

  async function fund(collab: Collab) {
    const token = session.token;
    if (!token) return;
    try {
      const result = await api.fund(token, collab.id);
      if (result.funded) {
        await refresh();
      } else if (result.clientSecret && result.publishableKey) {
        setCheckout({ clientSecret: result.clientSecret, publishableKey: result.publishableKey, collab });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the payment.");
    }
  }

  async function confirmFunding(collabId: string) {
    const token = session.token;
    if (!token) return;
    try {
      await api.fundConfirm(token, collabId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment confirmation failed.");
    }
    setCheckout(null);
    await refresh();
  }

  function setUpPayouts() {
    // Embedded onboarding — the Stripe KYC form renders inside this page.
    setOnboarding(true);
  }

  function logout() {
    session.clear();
    router.push("/");
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Nav cta={false} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-white">
              {user ? `Hey, ${user.name.split(" ")[0]}` : "Dashboard"}
            </h1>
            {user && (
              <p className="mt-1 text-zinc-400">
                OC wallet: <span className="font-semibold text-emerald-400">{money(user.balanceCents)}</span>
              </p>
            )}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => setShowForm((v) => !v)}
              className="rounded-xl bg-emerald-400 px-5 py-2.5 font-semibold text-zinc-950 transition hover:bg-emerald-300"
            >
              {showForm ? "Close" : "New collab"}
            </button>
            <button
              onClick={logout}
              className="rounded-xl border border-white/15 px-5 py-2.5 text-zinc-300 transition hover:bg-white/5"
            >
              Log out
            </button>
          </div>
        </div>

        {error && (
          <p className="mt-6 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300">
            {error}
          </p>
        )}

        {payConfig?.provider === "stripe" && payoutStatus && !payoutStatus.payoutsEnabled && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-5">
            <div>
              <p className="font-semibold text-amber-200">Set up payouts to get paid</p>
              <p className="mt-1 text-sm text-amber-200/70">
                Connect your bank details (takes ~2 minutes) so collab payments have somewhere to land.
              </p>
            </div>
            <button
              onClick={setUpPayouts}
              className="rounded-xl bg-amber-400 px-5 py-2.5 font-semibold text-zinc-950 transition hover:bg-amber-300"
            >
              Set up payouts
            </button>
          </div>
        )}

        {showForm && (
          <NewCollabForm
            onCreated={() => {
              setShowForm(false);
              refresh();
            }}
            onError={setError}
          />
        )}

        <section className="mt-10 space-y-4">
          {collabs.length === 0 && (
            <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center text-zinc-400">
              No collabs yet. Start one and lock in your first protected booking.
            </div>
          )}
          {collabs.map((c) => (
            <article key={c.id} className="rounded-2xl border border-white/10 bg-white/5 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-white">{c.title}</h2>
                  <p className="mt-1 text-sm text-zinc-400">
                    {c.role === "payer" ? `You → ${c.payee.name}` : `${c.payer.name} → You`} ·{" "}
                    {new Date(c.scheduledAt).toLocaleString()} {c.location && `· ${c.location}`}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide ${statusStyles[c.status]}`}
                >
                  {c.status}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <p className="text-sm text-zinc-300">
                  Total <span className="font-bold text-white">{money(c.amountCents)}</span>
                  {c.payment.heldCents > 0 && (
                    <span className="ml-2 text-emerald-300">({money(c.payment.heldCents)} locked in escrow)</span>
                  )}
                </p>
                <div className="flex gap-2">
                  {c.status === "proposed" && c.role === "payee" && (
                    <ActionButton onClick={() => act(c.id, "accept")}>Accept</ActionButton>
                  )}
                  {c.status === "accepted" && c.role === "payer" && (
                    <ActionButton onClick={() => fund(c)}>Lock deposit</ActionButton>
                  )}
                  {["proposed", "accepted", "funded"].includes(c.status) && (
                    <button
                      onClick={() => act(c.id, "cancel")}
                      className="rounded-lg border border-white/15 px-4 py-2 text-sm text-zinc-300 transition hover:bg-white/5"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
              {c.status === "funded" && (
                <p className="mt-4 rounded-lg bg-emerald-400/10 px-4 py-3 text-sm text-emerald-300">
                  Deposit locked. Open the One Collab mobile app at the meetup — both of you scan in
                  and the payment releases automatically.
                </p>
              )}
            </article>
          ))}
        </section>

        {checkout && (
          <CheckoutModal
            clientSecret={checkout.clientSecret}
            publishableKey={checkout.publishableKey}
            amountCents={checkout.collab.amountCents}
            title={checkout.collab.title}
            onSuccess={() => confirmFunding(checkout.collab.id)}
            onClose={() => setCheckout(null)}
          />
        )}

        {onboarding && payConfig?.publishableKey && (
          <PayoutOnboardingModal
            publishableKey={payConfig.publishableKey}
            onExit={() => {
              setOnboarding(false);
              refresh();
            }}
          />
        )}
      </main>
      <Footer />
    </div>
  );
}

function ActionButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300"
    >
      {children}
    </button>
  );
}

function NewCollabForm({ onCreated, onError }: { onCreated: () => void; onError: (m: string) => void }) {
  const [form, setForm] = useState({
    payeeEmail: "",
    title: "",
    description: "",
    amount: "",
    deposit: "",
    scheduledAt: "",
    location: "",
  });
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const token = session.token;
    if (!token) return;
    setBusy(true);
    try {
      const amountCents = Math.round(parseFloat(form.amount) * 100);
      const depositCents = form.deposit ? Math.round(parseFloat(form.deposit) * 100) : amountCents;
      await api.createCollab(token, {
        payeeEmail: form.payeeEmail,
        title: form.title,
        description: form.description || undefined,
        amountCents,
        depositCents,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        location: form.location || undefined,
      });
      onCreated();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not create collab.");
    } finally {
      setBusy(false);
    }
  }

  const input =
    "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-zinc-500 outline-none transition focus:border-emerald-400/60";

  return (
    <form onSubmit={submit} className="mt-8 grid gap-4 rounded-2xl border border-white/10 bg-white/5 p-6 sm:grid-cols-2">
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm text-zinc-300">Collaborator&apos;s email</span>
        <input
          required
          type="email"
          className={input}
          placeholder="artist@example.com"
          value={form.payeeEmail}
          onChange={(e) => setForm({ ...form, payeeEmail: e.target.value })}
        />
      </label>
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm text-zinc-300">Title</span>
        <input
          required
          className={input}
          placeholder="Live set at Warehouse 9"
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
      </label>
      <label>
        <span className="mb-1 block text-sm text-zinc-300">Total amount (USD)</span>
        <input
          required
          type="number"
          min="1"
          step="0.01"
          className={input}
          placeholder="300"
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: e.target.value })}
        />
      </label>
      <label>
        <span className="mb-1 block text-sm text-zinc-300">Deposit (USD, optional)</span>
        <input
          type="number"
          min="1"
          step="0.01"
          className={input}
          placeholder="Defaults to full amount"
          value={form.deposit}
          onChange={(e) => setForm({ ...form, deposit: e.target.value })}
        />
      </label>
      <label>
        <span className="mb-1 block text-sm text-zinc-300">When</span>
        <input
          required
          type="datetime-local"
          className={input}
          value={form.scheduledAt}
          onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
        />
      </label>
      <label>
        <span className="mb-1 block text-sm text-zinc-300">Location</span>
        <input
          className={input}
          placeholder="Warehouse 9, Detroit"
          value={form.location}
          onChange={(e) => setForm({ ...form, location: e.target.value })}
        />
      </label>
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm text-zinc-300">Details (optional)</span>
        <textarea
          className={input}
          rows={3}
          placeholder="Set length, equipment, arrival time…"
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="rounded-xl bg-emerald-400 py-3 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50 sm:col-span-2"
      >
        {busy ? "Creating…" : "Propose collab"}
      </button>
    </form>
  );
}
