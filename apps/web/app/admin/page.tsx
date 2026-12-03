"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  absUrl,
  api,
  money,
  type AdminCollabTx,
  type AdminPost,
  type AdminStats,
  type AdminTicketTx,
  type AdminUser,
} from "@/lib/api";
import { AppShell, ErrorNote, Spinner, useAuth } from "@/components/app-shell";

type Tab = "overview" | "posts" | "transactions" | "users";

export default function AdminPage() {
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const [tab, setTab] = useState<Tab>("overview");
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [posts, setPosts] = useState<AdminPost[]>([]);
  const [collabTxs, setCollabTxs] = useState<AdminCollabTx[]>([]);
  const [ticketTxs, setTicketTxs] = useState<AdminTicketTx[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user && user.role !== "admin") router.replace("/app");
  }, [loading, user, router]);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const [s, p, t, u] = await Promise.all([
        api.adminStats(token),
        api.adminPosts(token),
        api.adminTransactions(token),
        api.adminUsers(token),
      ]);
      setStats(s);
      setPosts(p.posts);
      setCollabTxs(t.collabs);
      setTicketTxs(t.tickets);
      setUsers(u.users);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load admin data.");
    }
  }, [token]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function removePost(id: string) {
    if (!token || !window.confirm("Remove this post for everyone?")) return;
    try {
      await api.adminDeletePost(token, id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the post.");
    }
  }

  async function resolve(id: string, outcome: "refund" | "release") {
    if (!token) return;
    try {
      await api.adminResolve(token, id, outcome);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resolve the dispute.");
    }
  }

  if (loading || !user || user.role !== "admin") {
    return (
      <AppShell user={user}>
        <Spinner />
      </AppShell>
    );
  }

  return (
    <AppShell user={user}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-white">
          Admin <span className="text-amber-400">dashboard</span>
        </h1>
        <div className="flex gap-2">
          {(["overview", "posts", "transactions", "users"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-full border px-4 py-1.5 text-sm font-bold capitalize transition ${
                tab === t ? "border-amber-400 bg-amber-400 text-zinc-950" : "border-white/15 text-zinc-400 hover:text-white"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <ErrorNote message={error} />

      {tab === "overview" && stats && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Users" value={String(stats.users)} />
          <Stat label="Posts" value={String(stats.posts)} sub={`${stats.comments} comments`} />
          <Stat label="Events" value={String(stats.events)} sub={`${stats.ticketsSold} tickets sold`} />
          <Stat label="Collabs" value={String(stats.collabs.total)} sub={`${stats.collabs.completed} completed`} />
          <Stat label="Escrow held" value={money(stats.escrowHeldCents)} accent />
          <Stat label="Platform fees earned" value={money(stats.feesEarnedCents)} accent />
          <Stat label="Total volume" value={money(stats.volumeCents)} />
          <Stat
            label="Open disputes"
            value={String(stats.collabs.disputed)}
            danger={stats.collabs.disputed > 0}
          />
        </div>
      )}

      {tab === "posts" && (
        <div className="mt-8 overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/5 text-zinc-400">
              <tr>
                <th className="p-3">Post</th>
                <th className="p-3">Author</th>
                <th className="p-3">Engagement</th>
                <th className="p-3">Posted</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {posts.map((p) => (
                <tr key={p.id}>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={absUrl(p.imageUrl) ?? ""} alt="" className="h-12 w-12 rounded-md object-cover" />
                      <span className="max-w-[220px] truncate text-zinc-300">{p.caption || "—"}</span>
                    </div>
                  </td>
                  <td className="p-3 text-zinc-300">
                    {p.user.name}
                    <span className="block text-xs text-zinc-500">{p.user.email}</span>
                  </td>
                  <td className="p-3 text-zinc-400">
                    {p.reactionCount} reactions · {p.commentCount} comments
                  </td>
                  <td className="p-3 text-zinc-500">{new Date(p.createdAt).toLocaleString()}</td>
                  <td className="p-3">
                    <button
                      onClick={() => removePost(p.id)}
                      className="rounded-lg border border-red-400/40 px-3 py-1.5 text-xs font-bold text-red-300 transition hover:bg-red-400/10"
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
              {posts.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-zinc-500">
                    No posts yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === "transactions" && (
        <div className="mt-8 space-y-10">
          <div>
            <h2 className="mb-3 text-lg font-bold text-white">Collab escrow</h2>
            <div className="overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/5 text-zinc-400">
                  <tr>
                    <th className="p-3">Collab</th>
                    <th className="p-3">Payer → Payee</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Fee</th>
                    <th className="p-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {collabTxs.map((c) => (
                    <tr key={c.id}>
                      <td className="max-w-[200px] truncate p-3 text-zinc-200">{c.title}</td>
                      <td className="p-3 text-zinc-400">
                        {c.payer.name} → {c.payee.name}
                      </td>
                      <td className="p-3 font-semibold text-white">{money(c.amountCents)}</td>
                      <td className="p-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold uppercase ${
                            c.status === "disputed"
                              ? "bg-red-400/15 text-red-300"
                              : c.status === "completed"
                              ? "bg-emerald-400/15 text-emerald-300"
                              : "bg-white/10 text-zinc-300"
                          }`}
                        >
                          {c.status}
                        </span>
                        {c.disputeReason && (
                          <span className="mt-1 block max-w-[180px] truncate text-xs text-red-300/80">
                            “{c.disputeReason}”
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-zinc-400">{c.feeCents ? money(c.feeCents) : "—"}</td>
                      <td className="p-3">
                        {c.status === "disputed" && (
                          <div className="flex gap-2">
                            <button
                              onClick={() => resolve(c.id, "refund")}
                              className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-bold text-zinc-200 transition hover:bg-white/5"
                            >
                              Refund payer
                            </button>
                            <button
                              onClick={() => resolve(c.id, "release")}
                              className="rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-300"
                            >
                              Release
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {collabTxs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-zinc-500">
                        No collab transactions yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h2 className="mb-3 text-lg font-bold text-white">Ticket sales</h2>
            <div className="overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/5 text-zinc-400">
                  <tr>
                    <th className="p-3">Event</th>
                    <th className="p-3">Buyer</th>
                    <th className="p-3">Host</th>
                    <th className="p-3">Price</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Bought</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {ticketTxs.map((t) => (
                    <tr key={t.id}>
                      <td className="max-w-[200px] truncate p-3 text-zinc-200">{t.eventTitle}</td>
                      <td className="p-3 text-zinc-400">{t.buyer.name}</td>
                      <td className="p-3 text-zinc-400">{t.hostName}</td>
                      <td className="p-3 font-semibold text-white">{money(t.priceCents)}</td>
                      <td className="p-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold uppercase ${
                            t.status === "redeemed"
                              ? "bg-emerald-400/15 text-emerald-300"
                              : t.status === "paid"
                              ? "bg-sky-400/15 text-sky-300"
                              : "bg-white/10 text-zinc-300"
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="p-3 text-zinc-500">{new Date(t.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                  {ticketTxs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-zinc-500">
                        No ticket sales yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className="mt-8 overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/5 text-zinc-400">
              <tr>
                <th className="p-3">User</th>
                <th className="p-3">Role</th>
                <th className="p-3">Wallet</th>
                <th className="p-3">Posts</th>
                <th className="p-3">Payouts</th>
                <th className="p-3">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="p-3 text-zinc-200">
                    {u.name}
                    <span className="block text-xs text-zinc-500">{u.email}</span>
                  </td>
                  <td className="p-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold uppercase ${
                        u.role === "admin" ? "bg-amber-400/15 text-amber-300" : "bg-white/10 text-zinc-400"
                      }`}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="p-3 font-semibold text-white">{money(u.balanceCents)}</td>
                  <td className="p-3 text-zinc-400">{u.postCount}</td>
                  <td className="p-3 text-zinc-400">{u.hasPayouts ? "✓ connected" : "—"}</td>
                  <td className="p-3 text-zinc-500">{new Date(u.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}

function Stat({
  label,
  value,
  sub,
  accent = false,
  danger = false,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
      <p className="text-sm text-zinc-500">{label}</p>
      <p
        className={`mt-1 text-2xl font-black ${
          danger ? "text-red-400" : accent ? "text-emerald-400" : "text-white"
        }`}
      >
        {value}
      </p>
      {sub && <p className="mt-1 text-xs text-zinc-500">{sub}</p>}
    </div>
  );
}
