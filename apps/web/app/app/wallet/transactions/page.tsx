"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, money, type WalletTransaction } from "@/lib/api";
import { AppShell, ErrorNote, Spinner, useAuth } from "@/components/app-shell";

export default function WalletTransactionsPage() {
  const { user, token, loading } = useAuth();
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const { transactions } = await api.walletTransactions(token, 200);
      setTransactions(transactions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load transactions.");
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AppShell user={user}>
      {loading ? (
        <Spinner />
      ) : (
        <div className="mx-auto max-w-xl">
          <div className="mb-4">
            <Link href="/app/wallet" className="text-sm text-emerald-300 hover:underline">
              ← Back to wallet
            </Link>
          </div>
          <h1 className="text-3xl font-bold text-white">All transactions</h1>
          <ErrorNote message={error} />
          <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4">
            {transactions.length === 0 ? (
              <p className="text-sm text-zinc-500">No transactions yet.</p>
            ) : (
              transactions.map((tx) => {
                const isAdd = tx.type === "add";
                return (
                  <div key={tx.id} className="flex items-center justify-between border-t border-white/10 py-3 first:border-t-0">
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
              })
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
