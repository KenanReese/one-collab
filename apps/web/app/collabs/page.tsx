import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Nav } from "@/components/chrome";

export const metadata: Metadata = {
  title: "Collabs for Brand and Influencer Campaigns | One Collab",
  description:
    "Run safer brand and influencer collabs with One Collab: lock deposits, review content, approve deliverables, and release payment after verified collaboration.",
  alternates: {
    canonical: "/collabs",
  },
};

export default function CollabsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Nav />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-20">
        <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl">
          Brand and influencer collabs that stay on track
        </h1>
        <p className="mt-6 text-lg text-zinc-300">
          Plan collabs in chat, lock terms, and manage delivery in one place. Brands can review
          creator footage and approve before posting, while creators know their payment is protected.
        </p>
        <ol className="mt-10 space-y-4">
          {[
            "Agree on scope, timeline, and price.",
            "Lock the deposit in escrow before production.",
            "Upload draft content for brand review and approval.",
            "Verify the collaboration and release payout.",
          ].map((step, index) => (
            <li key={step} className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <p className="text-sm font-bold text-emerald-400">Step {index + 1}</p>
              <p className="mt-1 text-zinc-300">{step}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="rounded-xl bg-emerald-400 px-5 py-3 font-semibold text-zinc-950 transition hover:bg-emerald-300"
          >
            Create collab account
          </Link>
          <Link
            href="/collaboration"
            className="rounded-xl border border-white/15 px-5 py-3 font-semibold text-white transition hover:bg-white/10"
          >
            Collaboration overview
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
