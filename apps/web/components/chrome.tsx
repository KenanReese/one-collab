import Image from "next/image";
import Link from "next/link";

export function Nav({ cta = true }: { cta?: boolean }) {
  return (
    <header className="sticky top-0 z-20 border-b border-white/10 bg-zinc-950/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/one-collab-logo.png" alt="One Collab logo" width={32} height={32} className="rounded-lg" />
          <span className="text-lg font-bold tracking-tight text-white">One Collab</span>
        </Link>
        <nav className="flex items-center gap-6 text-sm text-zinc-300">
          <Link href="/#the-app" className="hidden hover:text-white sm:block">
            The app
          </Link>
          <Link href="/#how-it-works" className="hidden hover:text-white sm:block">
            How it works
          </Link>
          <Link href="/#features" className="hidden hover:text-white sm:block">
            Features
          </Link>
          <Link href="/login" className="hover:text-white">
            Log in
          </Link>
          {cta && (
            <Link
              href="/signup"
              className="rounded-lg bg-emerald-400 px-4 py-2 font-semibold text-zinc-950 transition hover:bg-emerald-300"
            >
              Get started
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-white/10 py-10 text-center text-sm text-zinc-500">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-6">
        <p>© One Collab. Book with confidence.</p>
        <nav className="flex flex-wrap items-center justify-center gap-4 text-zinc-400">
          <Link href="/collaboration" className="hover:text-white">
            Collaboration
          </Link>
          <Link href="/collabs" className="hover:text-white">
            Collabs
          </Link>
          <Link href="/escrow" className="hover:text-white">
            Escrow
          </Link>
        </nav>
      </div>
    </footer>
  );
}
