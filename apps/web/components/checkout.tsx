"use client";

import { useState } from "react";
import { loadStripe } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { money } from "@/lib/api";

/**
 * In-app card checkout for locking a collab deposit.
 * Card details go straight to Stripe from the browser — they never touch the OC API.
 */
export function CheckoutModal({
  clientSecret,
  publishableKey,
  amountCents,
  title,
  onSuccess,
  onClose,
}: {
  clientSecret: string;
  publishableKey: string;
  amountCents: number;
  title: string;
  onSuccess: () => void;
  onClose: () => void;
}) {
  const [stripePromise] = useState(() => loadStripe(publishableKey));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-zinc-900 p-6">
        <h2 className="text-xl font-bold text-white">Lock {money(amountCents)} in escrow</h2>
        <p className="mt-1 text-sm text-zinc-400">{title}</p>
        <div className="mt-5">
          <Elements
            stripe={stripePromise}
            options={{ clientSecret, appearance: { theme: "night", variables: { colorPrimary: "#34d399" } } }}
          >
            <CheckoutForm onSuccess={onSuccess} onClose={onClose} />
          </Elements>
        </div>
      </div>
    </div>
  );
}

function CheckoutForm({ onSuccess, onClose }: { onSuccess: () => void; onClose: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    const result = await stripe.confirmPayment({ elements, redirect: "if_required" });
    if (result.error) {
      setError(result.error.message ?? "Payment failed.");
      setBusy(false);
      return;
    }
    onSuccess();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <PaymentElement />
      {error && (
        <p className="rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</p>
      )}
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={busy || !stripe}
          className="flex-1 rounded-xl bg-emerald-400 py-3 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
        >
          {busy ? "Processing…" : "Pay & lock deposit"}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="rounded-xl border border-white/15 px-5 py-3 text-zinc-300 transition hover:bg-white/5 disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
      <p className="text-center text-xs text-zinc-500">
        Secured by Stripe. Funds are held by One Collab until both of you scan in.
      </p>
    </form>
  );
}
