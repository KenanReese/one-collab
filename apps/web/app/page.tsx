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
    title: "Discover & connect",
    body: "Browse portfolios in the feed, follow creators you rate, and DM to talk details — all inside OC.",
  },
  {
    n: "02",
    title: "Book & lock the deposit",
    body: "Agree on price, date, and place. The booking party locks funds in OC escrow — committed, but not paid out.",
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
    icon: "🔒",
    title: "Escrow-protected deposits",
    body: "Funds are locked before the collab and only move when both sides scan in. Cancel before the meetup and the payer is refunded.",
  },
  {
    icon: "⇄",
    title: "Dual QR check-in",
    body: "Each party gets a unique QR code per collab. Scanning the other side's code is cryptographic proof you met.",
  },
  {
    icon: "⚖️",
    title: "Dispute & no-show protection",
    body: "Someone didn't show? Open a dispute and escrow freezes instantly — money moves only when it's resolved: refund or release.",
  },
  {
    icon: "📸",
    title: "Portfolio profiles & feed",
    body: "Post your work, build a following, and get booked by people who can already see what you do. Reactions and comments included.",
  },
  {
    icon: "💬",
    title: "Built-in chat",
    body: "Talk details in DMs, then turn the conversation into a protected booking with one tap — no switching apps, no sketchy deposits.",
  },
  {
    icon: "🎟️",
    title: "Event tickets & door scan",
    body: "Hosts post events and sell presale tickets in-app ($25 now beats $30 at the gate). Fans show their QR ticket at the door — hosts scan them straight in.",
  },
  {
    icon: "🔔",
    title: "Schedule & notifications",
    body: "A calendar of every collab, plus push alerts for booking requests, messages, locked deposits, and the moment you get paid.",
  },
];

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://one-collab.app";

const structuredData = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "One Collab",
    alternateName: "One Collab OC",
    url: siteUrl,
    description:
      "One Collab is a collaboration app where brands, influencers, and creators lock deposits in escrow and release payment after verified check-in.",
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "One Collab",
    url: siteUrl,
  },
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "One Collab",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web, iOS, Android",
    description:
      "A collab and collaboration platform with escrow-protected payments, messaging, and verified check-in for service bookings.",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
  },
];

function PhoneFrame({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-60 rounded-[2.6rem] border border-white/20 bg-gradient-to-b from-zinc-700 via-zinc-900 to-zinc-950 p-[7px] shadow-[0_35px_80px_-25px_rgba(16,185,129,0.35)]">
        <span className="absolute -left-[3px] top-24 h-10 w-1 rounded-full bg-zinc-500/60" />
        <span className="absolute -left-[3px] top-40 h-16 w-1 rounded-full bg-zinc-500/60" />
        <span className="absolute -right-[3px] top-32 h-14 w-1 rounded-full bg-zinc-500/60" />
        <div className="relative overflow-hidden rounded-[2.15rem] border border-white/10 bg-zinc-950">
          <div className="absolute left-1/2 top-1.5 z-20 flex h-6 w-28 -translate-x-1/2 items-center justify-center gap-1.5 rounded-full bg-zinc-900/95">
            <span className="h-1 w-8 rounded-full bg-zinc-700" />
            <span className="h-2 w-2 rounded-full bg-zinc-700" />
          </div>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white/10 to-transparent" />
          <div className="h-[26rem] overflow-hidden px-3 pb-3 pt-9 text-left">{children}</div>
        </div>
      </div>
      <p className="text-sm font-semibold text-zinc-400">{label}</p>
    </div>
  );
}

function MockAvatar({ initial, color = "bg-emerald-900 text-emerald-300" }: { initial: string; color?: string }) {
  return (
    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold ${color}`}>
      {initial}
    </span>
  );
}

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Nav />
      <main className="flex-1">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(52,211,153,0.18),transparent_60%)]" />
          <div className="mx-auto max-w-6xl px-6 py-24 text-center sm:py-32">
            <p className="mb-4 inline-block rounded-full border border-emerald-400/30 bg-emerald-400/10 px-4 py-1 text-sm text-emerald-300">
              Discover. Connect. Book. Get paid — safely.
            </p>
            <h1 className="mx-auto max-w-3xl text-5xl font-black tracking-tight text-white sm:text-6xl">
              The social app where booking is <span className="text-emerald-400">safe</span>.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg text-zinc-400">
              Post your work. Build a following. Chat with clients, brands, and creators. Then lock
              payment in escrow until both sides verify the work. One Collab is where creators get
              discovered <span className="text-zinc-200">and</span> get paid.
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/signup"
                className="rounded-xl bg-emerald-400 px-8 py-4 text-lg font-bold text-zinc-950 transition hover:bg-emerald-300"
              >
                Create your free account
              </Link>
              <a
                href="/downloads/one-collab-android-arm64-v4.apk"
                download
                className="rounded-xl border border-emerald-300/50 px-8 py-4 text-lg font-semibold text-emerald-200 transition hover:bg-emerald-300/10"
              >
                Download Android APK
              </a>
              <Link
                href="/#the-app"
                className="rounded-xl border border-white/15 px-8 py-4 text-lg font-semibold text-white transition hover:bg-white/5"
              >
                See the app
              </Link>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-4">
          <p className="mx-auto max-w-4xl text-center text-sm text-zinc-500">
            One Collab helps with collaboration and collabs by combining creator discovery with escrow
            payments so brands, influencers, and clients can book safely.
          </p>
        </section>

        {/* App mockups */}
        <section id="the-app" className="mx-auto max-w-6xl scroll-mt-20 px-6 pb-8">
          <h2 className="text-center text-3xl font-bold text-white sm:text-4xl">
            A network, a calendar, and an escrow — in one app
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-zinc-400">
            Everything between “love your work” and “payment received” happens in One Collab.
          </p>
          <div className="mt-12 grid justify-items-center gap-10 sm:grid-cols-2 lg:grid-cols-4">
            {/* Feed */}
            <PhoneFrame label="Share work, react, comment">
              <p className="text-sm font-black text-white">One Collab</p>
              <div className="mt-2 flex gap-1.5">
                <span className="rounded-full bg-emerald-400 px-2.5 py-0.5 text-[10px] font-bold text-zinc-950">
                  For you
                </span>
                <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-[10px] font-bold text-zinc-400">
                  Following
                </span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <MockAvatar initial="M" />
                <div>
                  <p className="text-[11px] font-bold text-white">Marcus Beats</p>
                  <p className="text-[9px] text-zinc-500">@marcus</p>
                </div>
                <span className="ml-auto text-[10px] font-bold text-emerald-400">Follow</span>
              </div>
              <div className="relative mt-2 aspect-square overflow-hidden rounded-xl">
                <Image src="/images/dj-host.jpg" alt="DJ set post in the One Collab feed" fill className="object-cover" />
              </div>
              <div className="mt-2 flex gap-1.5">
                <span className="rounded-full border border-emerald-400 bg-emerald-400/15 px-2 py-0.5 text-[10px] text-emerald-300">
                  👍 12
                </span>
                <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-zinc-300">❤️ 34</span>
                <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-zinc-300">💬 8</span>
              </div>
              <p className="mt-2 text-[10px] leading-4 text-zinc-300">
                <span className="font-bold text-white">marcus</span> Rooftop set, booked on OC 🙌
              </p>
            </PhoneFrame>

            {/* Chat */}
            <PhoneFrame label="DM, then book in one tap">
              <div className="flex items-center gap-2">
                <MockAvatar initial="A" color="bg-sky-900 text-sky-300" />
                <p className="text-xs font-bold text-white">Ava Artist</p>
              </div>
              <div className="mt-4 space-y-2">
                <div className="max-w-[85%] rounded-2xl bg-zinc-800 px-3 py-2 text-[10px] leading-4 text-zinc-200">
                  Loved your last set 🔥 Are you free Friday the 18th?
                </div>
                <div className="ml-auto max-w-[85%] rounded-2xl bg-emerald-400 px-3 py-2 text-[10px] leading-4 font-medium text-zinc-950">
                  Yes! $300 for a 1-hour set. Send the collab 👇
                </div>
                <div className="max-w-[85%] rounded-2xl bg-zinc-800 px-3 py-2 text-[10px] leading-4 text-zinc-200">
                  Done — deposit locked in escrow. See you Friday 🎉
                </div>
              </div>
              <div className="mt-4 rounded-xl border border-emerald-400/40 bg-emerald-400/10 p-2.5">
                <p className="text-[10px] font-bold text-emerald-300">Live set at Warehouse 9</p>
                <p className="text-[9px] text-zinc-400">Fri Dec 18 · 9:00 PM · $300.00</p>
                <p className="mt-1 text-[9px] font-bold uppercase tracking-wide text-emerald-400">
                  🔒 $300 locked in escrow
                </p>
              </div>
            </PhoneFrame>

            {/* Calendar */}
            <PhoneFrame label="Every collab on your calendar">
              <p className="text-sm font-black text-white">Schedule</p>
              <p className="mt-2 text-[11px] font-bold text-zinc-300">December 2026</p>
              <div className="mt-2 grid grid-cols-7 gap-1 text-center">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                  <span key={i} className="text-[8px] font-bold text-zinc-500">
                    {d}
                  </span>
                ))}
                {Array.from({ length: 28 }, (_, i) => {
                  const day = i + 1;
                  const hasEvent = [4, 11, 18, 23].includes(day);
                  const selected = day === 18;
                  return (
                    <span
                      key={`d${day}`}
                      className={`grid aspect-square place-items-center rounded-full text-[9px] ${
                        selected ? "bg-emerald-400 font-bold text-zinc-950" : "text-zinc-300"
                      }`}
                    >
                      {day}
                      {hasEvent && !selected && <span className="-mt-0.5 block h-1 w-1 rounded-full bg-emerald-400" />}
                    </span>
                  );
                })}
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="rounded-lg border border-white/10 bg-zinc-900 p-2">
                  <p className="text-[10px] font-bold text-white">Live set at Warehouse 9</p>
                  <p className="text-[9px] text-zinc-400">9:00 PM · $300 · 🔒 funded</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-zinc-900 p-2">
                  <p className="text-[10px] font-bold text-white">Studio session w/ Ava</p>
                  <p className="text-[9px] text-zinc-400">Dec 23 · $150 · accepted</p>
                </div>
              </div>
            </PhoneFrame>

            {/* Escrow / check-in */}
            <PhoneFrame label="Scan in · escrow releases">
              <p className="text-sm font-black text-white">Live set at Warehouse 9</p>
              <span className="mt-1 inline-block rounded-full border border-emerald-400/50 px-2 py-0.5 text-[9px] font-bold tracking-wide text-emerald-300">
                FUNDED
              </span>
              <div className="mt-3 rounded-xl border border-white/10 bg-zinc-900 p-2.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-zinc-400">Total</span>
                  <span className="font-bold text-emerald-400">$300.00</span>
                </div>
                <div className="mt-1 flex justify-between text-[10px]">
                  <span className="text-zinc-400">In escrow</span>
                  <span className="font-bold text-white">$300.00</span>
                </div>
              </div>
              <div className="mt-3 rounded-xl border border-emerald-400/40 p-2.5 text-center">
                <p className="text-[10px] font-bold text-white">Meetup check-in</p>
                <div className="mx-auto mt-2 grid h-24 w-24 grid-cols-6 gap-0.5 rounded-lg bg-white p-1.5">
                  {Array.from({ length: 36 }, (_, i) => (
                    <span key={i} className={`rounded-[1px] ${[0,1,2,5,6,8,11,12,14,15,17,19,21,24,26,27,29,30,31,33,35,4,10,22,28].includes(i) ? "bg-zinc-950" : "bg-white"}`} />
                  ))}
                </div>
                <p className="mt-2 text-[9px] text-zinc-400">Both scan → payment releases instantly</p>
              </div>
              <p className="mt-3 rounded-lg bg-emerald-400/10 p-2 text-center text-[10px] font-bold text-emerald-300">
                🎉 You got paid — $291.00
              </p>
            </PhoneFrame>
          </div>
        </section>

        {/* Brand x influencer */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <div className="grid gap-10 lg:grid-cols-[1.05fr_1fr] lg:items-center">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-400/10 px-4 py-1 text-sm font-semibold text-sky-300">
                New workflow · Brand deals
              </p>
              <h2 className="mt-4 text-3xl font-bold text-white sm:text-4xl">
                Built for brands hiring influencers
              </h2>
              <p className="mt-4 max-w-xl text-zinc-400">
                Brands can safely commission ad content, influencers can deliver with confidence, and
                payout only happens after draft approval and final verification.
              </p>
              <div className="mt-8 space-y-3">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <p className="text-sm font-semibold text-white">1) Brand sends campaign brief + locks funds</p>
                  <p className="mt-1 text-sm text-zinc-400">
                    Fee and deposit are secured in escrow before production starts.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <p className="text-sm font-semibold text-white">2) Influencer uploads draft for review</p>
                  <p className="mt-1 text-sm text-zinc-400">
                    Brand approves or requests revisions before any public post goes live.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <p className="text-sm font-semibold text-white">3) Live content shared + dual verification</p>
                  <p className="mt-1 text-sm text-zinc-400">
                    Once both sides verify delivery, escrow releases automatically.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4">
              <figure className="group relative overflow-hidden rounded-3xl border border-white/10 bg-zinc-900 shadow-2xl shadow-zinc-900/60">
                <Image
                  src="/images/brand-influencer-video-call.png"
                  alt="Brand manager and influencer reviewing campaign details together on a video call."
                  width={1536}
                  height={1024}
                  className="aspect-[3/2] w-full object-cover transition duration-500 group-hover:scale-105"
                />
                <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-zinc-950/95 via-zinc-950/70 to-transparent p-5">
                  <p className="text-sm font-semibold text-white">Live briefing on video call</p>
                  <p className="mt-1 text-xs text-zinc-300">Align campaign goals, talking points, and deliverables in real time.</p>
                </figcaption>
              </figure>

              <div className="grid gap-4 sm:grid-cols-2">
                <figure className="group relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-900">
                  <Image
                    src="/images/brand-review-footage.png"
                    alt="Influencer reviewing ad footage while brand comments and approval checklist are visible."
                    width={1536}
                    height={1024}
                    className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-zinc-950/95 via-zinc-950/70 to-transparent p-4">
                    <p className="text-xs font-semibold text-white">Draft review before posting</p>
                  </figcaption>
                </figure>
                <figure className="group relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-900">
                  <Image
                    src="/images/brand-collab-workflow.png"
                    alt="Brand and influencer completing the secure approval workflow from escrow lock to publish-ready status."
                    width={1536}
                    height={1024}
                    className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-zinc-950/95 via-zinc-950/70 to-transparent p-4">
                    <p className="text-xs font-semibold text-white">Escrow → approve → publish workflow</p>
                  </figcaption>
                </figure>
              </div>
            </div>
          </div>
        </section>

        {/* Who it's for */}
        <section className="mx-auto max-w-6xl px-6 py-20">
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
              A promoter finds an artist in the feed, DMs her, and locks a $300 deposit for Friday's
              show. She sees the money is secured and confirms. On the night, they scan each other in
              at the venue — and the payment hits her account before the first song ends. If either
              side no-shows, a dispute freezes the money until it's made right.
            </p>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20">
          <h2 className="text-center text-3xl font-bold text-white sm:text-4xl">
            Protection for both sides, social by design
          </h2>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="rounded-2xl border border-white/10 bg-white/5 p-8">
                <span className="text-2xl">{f.icon}</span>
                <h3 className="mt-3 text-xl font-semibold text-white">{f.title}</h3>
                <p className="mt-3 leading-relaxed text-zinc-400">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-8">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-8">
            <h2 className="text-2xl font-bold text-white sm:text-3xl">
              Looking for collaboration tools, collabs, or escrow booking?
            </h2>
            <p className="mt-3 max-w-3xl text-zinc-400">
              Explore focused pages to learn how One Collab helps brands, influencers, and creators
              collaborate safely with protected payments.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/collaboration"
                className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Collaboration platform
              </Link>
              <Link
                href="/collabs"
                className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Collabs for brands & influencers
              </Link>
              <Link
                href="/escrow"
                className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Escrow payments for services
              </Link>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-6 pb-24">
          <div className="rounded-3xl border border-emerald-400/30 bg-gradient-to-br from-emerald-400/15 to-transparent p-12 text-center">
            <h2 className="text-3xl font-bold text-white">Ready for your first protected collab?</h2>
            <p className="mt-3 text-zinc-400">
              Sign up free, then do everything in the app — post your work, chat, book, scan in, get paid.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/signup"
                className="inline-block rounded-xl bg-emerald-400 px-8 py-4 text-lg font-bold text-zinc-950 transition hover:bg-emerald-300"
              >
                Join One Collab
              </Link>
              <a
                href="/downloads/one-collab-android-arm64-v4.apk"
                download
                className="inline-block rounded-xl border border-white/20 px-8 py-4 text-lg font-semibold text-white transition hover:bg-white/10"
              >
                Get Android APK
              </a>
            </div>
            <p className="mt-3 text-xs text-zinc-500">
              Android 64-bit (arm64-v8a). You may need to allow installs from this source.
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

