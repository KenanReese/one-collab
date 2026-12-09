import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Nav } from "@/components/chrome";

export const metadata: Metadata = {
  title: "Collaboration Platform for Brands, Influencers, and Creators | One Collab",
  description:
    "One Collab is a collaboration platform for booking services safely with escrow-protected payments, messaging, and verified check-in.",
  alternates: {
    canonical: "/collaboration",
  },
};

export default function CollaborationPage() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Nav />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-20">
        <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl">
          Collaboration, without payment risk
        </h1>
        <p className="mt-6 text-lg text-zinc-300">
          One Collab helps brands, influencers, and creators collaborate with clear terms, scheduled
          meetups, and escrow-protected payouts. Instead of sending money to strangers, funds are
          locked first and released after verified check-in.
        </p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <h2 className="text-xl font-semibold text-white">For brands and clients</h2>
            <p className="mt-2 text-zinc-400">
              Book creators with confidence. Payment only releases when the collaboration happens.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <h2 className="text-xl font-semibold text-white">For creators and influencers</h2>
            <p className="mt-2 text-zinc-400">
              Know the budget is real before you show up. Get paid as soon as both parties verify.
            </p>
          </div>
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="rounded-xl bg-emerald-400 px-5 py-3 font-semibold text-zinc-950 transition hover:bg-emerald-300"
          >
            Start collaborating
          </Link>
          <Link
            href="/escrow"
            className="rounded-xl border border-white/15 px-5 py-3 font-semibold text-white transition hover:bg-white/10"
          >
            See escrow flow
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
