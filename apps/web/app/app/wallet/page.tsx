"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, money, type WalletTransaction } from "@/lib/api";
import { AppShell, ErrorNote, Spinner, useAuth } from "@/components/app-shell";

function TxRow({ tx }: { tx: WalletTransaction }) {
  const isAdd = tx.type === "add";
  return (
    <div className="flex items-center justify-between border-t border-white/10 py-2.5">
      <div>
        <p className="text-sm font-bold text-white">{isAdd ? "Add funds" : "Withdraw funds"}</p>
        <p className="text-xs text-zinc-500">{new Date(tx.createdAt).toLocaleString()}</p>
      </div>
      <p className={`text-sm font-black ${isAdd ? "text-emerald-300" : "text-zinc-200"}`}>
        {isAdd ? "+" : "-"}
        {money(tx.amountCents)}
      </p>
    </div>
  );
}

export default function WalletPage() {
  const { user, token, loading, refresh } = useAuth();
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [error, setError] = useState<string | null>(null);

  const preview = useMemo(() => transactions.slice(0, 5), [transactions]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const { transactions } = await api.walletTransactions(token, 30);
      setTransactions(transactions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load wallet.");
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function doWalletAction(type: "add" | "withdraw") {
    if (!token) return;
    const raw = window.prompt(type === "add" ? "Amount to add ($)" : "Amount to withdraw ($)");
    if (raw == null) return;
    const dollars = Number(raw);
    if (!Number.isFinite(dollars) || dollars <= 0) {
      setError("Enter an amount greater than 0.");
      return;
    }
    try {
      if (type === "add") await api.walletAdd(token, Math.round(dollars * 100));
      else await api.walletWithdraw(token, Math.round(dollars * 100));
      await Promise.all([load(), refresh()]);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update wallet.");
    }
  }

  return (
    <AppShell user={user}>
      {loading ? (
        <Spinner />
      ) : (
        <div className="mx-auto max-w-xl">
          <h1 className="text-3xl font-bold text-white">Wallet</h1>
          <p className="mt-1 text-zinc-400">Add or withdraw funds, then track your wallet activity.</p>
          <ErrorNote message={error} />

          <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-sm text-zinc-500">OC wallet balance</p>
            <p className="text-3xl font-black text-emerald-400">{money(user?.balanceCents ?? 0)}</p>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => doWalletAction("add")}
                className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-zinc-950 transition hover:bg-emerald-300"
              >
                Add funds
              </button>
              <button
                onClick={() => doWalletAction("withdraw")}
                className="rounded-lg border border-white/15 px-4 py-2 text-sm font-bold text-zinc-200 transition hover:bg-white/5"
              >
                Withdraw funds
              </button>
            </div>
          </div>

          <Link href="/app/wallet/transactions" className="mt-5 block rounded-2xl border border-white/10 bg-white/5 p-4">
            <div className="mb-1 flex items-center justify-between">
              <p className="text-sm font-bold text-white">Recent transactions</p>
              <span className="text-xs font-bold text-emerald-300">View all →</span>
            </div>
            {preview.length === 0 ? (
              <p className="text-sm text-zinc-500">No wallet transactions yet.</p>
            ) : (
              preview.map((tx) => <TxRow key={tx.id} tx={tx} />)
            )}
          </Link>
        </div>
      )}
    </AppShell>
  );
}
