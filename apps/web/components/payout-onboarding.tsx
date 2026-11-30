"use client";

import { useState } from "react";
import { loadConnectAndInitialize } from "@stripe/connect-js";
import { ConnectAccountOnboarding, ConnectComponentsProvider } from "@stripe/react-connect-js";
import { api, session } from "@/lib/api";

/**
 * Stripe Connect embedded onboarding — the payout/KYC form renders inside
 * One Collab's own dashboard. No redirect, no stripe.com, no Stripe login.
 */
export function PayoutOnboardingModal({
  publishableKey,
  onExit,
}: {
  publishableKey: string;
  onExit: () => void;
}) {
  const [connectInstance] = useState(() =>
    loadConnectAndInitialize({
      publishableKey,
      fetchClientSecret: async () => {
        const token = session.token;
        if (!token) throw new Error("Signed out.");
        const { clientSecret } = await api.accountSession(token);
        return clientSecret;
      },
      appearance: {
        variables: {
          colorPrimary: "#34d399",
          colorBackground: "#18181b",
          colorText: "#fafafa",
          colorSecondaryText: "#a1a1aa",
          colorBorder: "#27272a",
          borderRadius: "12px",
        },
      },
    })
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-white/10 bg-zinc-900">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-white">Set up payouts</h2>
            <p className="text-sm text-zinc-400">One-time identity check so your money has somewhere to land.</p>
          </div>
          <button
            onClick={onExit}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-sm text-zinc-300 transition hover:bg-white/5"
          >
            Close
          </button>
        </div>
        <div className="overflow-y-auto p-6">
          <ConnectComponentsProvider connectInstance={connectInstance}>
            <ConnectAccountOnboarding onExit={onExit} />
          </ConnectComponentsProvider>
        </div>
      </div>
    </div>
  );
}
