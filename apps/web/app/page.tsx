import Image from "next/image";
import Link from "next/link";
import { Nav, Footer } from "@/components/chrome";

const showcases = [
  {
    src: "/images/photographer-family.jpg",
    alt: "A photographer greeting a family at a golden-hour photo session",
    who: "Photographers × families",
    line: "Session booked, deposit locked, everyone shows up.",
  },
  {
    src: "/images/engineer-singer.jpg",
    alt: "A studio engineer fist-bumping a singer arriving at the studio",
    who: "Engineers × artists",
    line: "Studio time is paid the moment the session starts.",
  },
  {
    src: "/images/promoter-artist.jpg",
    alt: "A club promoter welcoming a rap artist on stage in front of a crowd",
    who: "Promoters × performers",
    line: "No ghosted bookings. The show goes on.",
  },
  {
    src: "/images/stylist-client.jpg",
    alt: "A hair stylist hugging her client arriving at a trendy salon",
    who: "Stylists × clients",
    line: "No-shows stop costing you money.",
  },
  {
    src: "/images/trainer-client.jpg",
    alt: "A personal trainer high-fiving his client at a sunrise park workout",
    who: "Trainers × athletes",
    line: "Every session paid the moment you both show up.",
  },
  {
    src: "/images/barber-client.jpg",
    alt: "A barber dapping up his client at an urban barbershop",
    who: "Barbers × regulars",
    line: "The chair is never empty for nothing.",
  },
  {
    src: "/images/tattoo-client.jpg",
    alt: "A tattoo artist showing a design sketch to an excited client",
    who: "Tattoo artists × collectors",
    line: "Deposits locked before the needle touches skin.",
  },
  {
    src: "/images/dj-host.jpg",
    alt: "A DJ greeting the event host at a rooftop party at dusk",
    who: "DJs × event hosts",
    line: "Booked, locked, and paid before the last track.",
  },
];

const steps = [
  {
    n: "01",
    title: "Agree on the collab",
    body: "Find your collaborator, set the price, deposit, date, and location — all inside One Collab.",
  },
  {
    n: "02",
    title: "Lock the deposit",
    body: "The booking party locks funds in OC escrow. The money is committed, but nobody gets paid yet.",
  },
  {
    n: "03",
    title: "Scan in together",
    body: "At the meetup, both parties scan each other's QR code in the app to prove everyone showed up.",
  },
  {
    n: "04",
    title: "Payment releases",
    body: "The instant both check-ins land, escrow releases and the collaborator gets paid. No ghosting, no scams.",
  },
];

const features = [
  {
    title: "Escrow-protected deposits",
    body: "Funds are locked before the collab and only move when both sides scan in. Cancel before the meetup and the payer is refunded.",
  },
  {
    title: "Dual QR check-in",
    body: "Each party gets a unique QR code per collab. Scanning the other side's code is cryptographic proof you met.",
  },
  {
    title: "Built-in scheduling",
    body: "Every collab has a time and place. Both calendars stay in sync, and the check-in window keeps everyone honest.",
  },
  {
    title: "For every kind of collab",
    body: "Promoters booking artists, brands hiring creators, clients paying freelancers — if money meets a meetup, OC protects it.",
  },
];

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Nav />
      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(52,211,153,0.18),transparent_60%)]" />
          <div className="mx-auto max-w-6xl px-6 py-24 text-center sm:py-32">
            <p className="mb-4 inline-block rounded-full border border-emerald-400/30 bg-emerald-400/10 px-4 py-1 text-sm text-emerald-300">
              Deposits locked. Schedules set. Scams stopped.
            </p>
            <h1 className="mx-auto max-w-3xl text-5xl font-black tracking-tight text-white sm:text-6xl">
              Book collabs without getting <span className="text-emerald-400">burned</span>.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg text-zinc-400">
              One Collab holds the payment in escrow until both of you scan in at the meetup.
              Photographers, studios, promoters, beauty pros — the client knows the pro will show,
              and the pro knows the money is real.
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/signup"
                className="rounded-xl bg-emerald-400 px-8 py-4 text-lg font-bold text-zinc-950 transition hover:bg-emerald-300"
              >
                Create your free account
              </Link>
              <Link
                href="/#how-it-works"
                className="rounded-xl border border-white/15 px-8 py-4 text-lg font-semibold text-white transition hover:bg-white/5"
              >
                See how it works
              </Link>
            </div>
          </div>
        </section>

        {/* Who it's for */}
        <section className="mx-auto max-w-6xl px-6 pb-8">
          <h2 className="text-center text-3xl font-bold text-white sm:text-4xl">
            For everyone offering a service
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-zinc-400">
            If money meets a meetup, One Collab protects it — on both sides of the handshake.
          </p>
          <div className="mt-12 grid gap-6 sm:grid-cols-2">
            {showcases.map((s) => (
              <figure
                key={s.who}
                className="group relative overflow-hidden rounded-3xl border border-white/10"
              >
                <Image
                  src={s.src}
                  alt={s.alt}
                  width={1536}
                  height={1024}
                  className="aspect-[3/2] w-full object-cover transition duration-500 group-hover:scale-105"
                />
                <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-zinc-950/95 via-zinc-950/60 to-transparent p-6 pt-16">
                  <p className="text-sm font-bold uppercase tracking-wide text-emerald-300">{s.who}</p>
                  <p className="mt-1 text-lg font-semibold text-white">{s.line}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20">
          <h2 className="text-center text-3xl font-bold text-white sm:text-4xl">How One Collab works</h2>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s) => (
              <div key={s.n} className="rounded-2xl border border-white/10 bg-white/5 p-6">
                <span className="text-sm font-bold text-emerald-400">{s.n}</span>
                <h3 className="mt-2 text-lg font-semibold text-white">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Example scenario */}
        <section className="border-y border-white/10 bg-white/[0.03]">
          <div className="mx-auto max-w-4xl px-6 py-20 text-center">
            <h2 className="text-3xl font-bold text-white">
              “I want to book the artist — but I'm not wiring money to a stranger.”
            </h2>
            <p className="mx-auto mt-6 max-w-2xl text-lg text-zinc-400">
              A promoter locks a $300 deposit for Friday's show. The artist sees funds are secured
              and confirms. On the night, they scan each other in at the venue — and the payment hits
              the artist's wallet before the first song ends.
            </p>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20">
          <h2 className="text-center text-3xl font-bold text-white sm:text-4xl">
            Protection for both sides
          </h2>
          <div className="mt-12 grid gap-6 sm:grid-cols-2">
            {features.map((f) => (
              <div key={f.title} className="rounded-2xl border border-white/10 bg-white/5 p-8">
                <h3 className="text-xl font-semibold text-white">{f.title}</h3>
                <p className="mt-3 leading-relaxed text-zinc-400">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-6 pb-24">
          <div className="rounded-3xl border border-emerald-400/30 bg-gradient-to-br from-emerald-400/15 to-transparent p-12 text-center">
            <h2 className="text-3xl font-bold text-white">Ready for your first protected collab?</h2>
            <p className="mt-3 text-zinc-400">
              Sign up on the web, then manage check-ins from the One Collab mobile app.
            </p>
            <Link
              href="/signup"
              className="mt-8 inline-block rounded-xl bg-emerald-400 px-8 py-4 text-lg font-bold text-zinc-950 transition hover:bg-emerald-300"
            >
              Join One Collab
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
