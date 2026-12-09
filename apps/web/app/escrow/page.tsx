import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Nav } from "@/components/chrome";

export const metadata: Metadata = {
  title: "Escrow Payments for Service Bookings | One Collab",
  description:
    "Use escrow for service bookings with One Collab. Lock deposits upfront and release payout after both parties verify the meetup.",
  alternates: {
    canonical: "/escrow",
  },
};

export default function EscrowPage() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Nav />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-20">
        <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl">
          Escrow for creative and service bookings
        </h1>
        <p className="mt-6 text-lg text-zinc-300">
          One Collab escrow protects both sides of the deal. Clients avoid scam risk, and creators
          avoid unpaid work. Money is locked before the date and released after check-in confirms the
          collaboration is happening.
        </p>
        <div className="mt-10 rounded-2xl border border-white/10 bg-white/5 p-6">
          <h2 className="text-xl font-semibold text-white">How escrow works in One Collab</h2>
          <ul className="mt-4 list-disc space-y-2 pl-6 text-zinc-300">
            <li>Book with agreed terms and lock the deposit.</li>
            <li>Both users scan in at meetup time.</li>
            <li>Payout releases automatically after verification.</li>
            <li>Disputes freeze funds for fair resolution.</li>
          </ul>
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="rounded-xl bg-emerald-400 px-5 py-3 font-semibold text-zinc-950 transition hover:bg-emerald-300"
          >
            Use escrow on your next booking
          </Link>
          <Link
            href="/collabs"
            className="rounded-xl border border-white/15 px-5 py-3 font-semibold text-white transition hover:bg-white/10"
          >
            See collab workflow
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
