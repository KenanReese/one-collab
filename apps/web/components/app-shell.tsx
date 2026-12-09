"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { absUrl, api, session, type User, ApiError } from "@/lib/api";

export function useAuth() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const t = session.token;
    if (!t) {
      router.push("/login");
      return;
    }
    try {
      const { user } = await api.me(t);
      if (user.kycStatus !== "verified") {
        router.push("/kyc");
        return;
      }
      setUser(user);
      setToken(t);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        session.clear();
        router.push("/login");
        return;
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { user, token, loading, refresh };
}

export function UserAvatar({
  user,
  size = 36,
}: {
  user: { name: string; avatarUrl?: string | null };
  size?: number;
}) {
  const url = absUrl(user.avatarUrl);
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt={user.name}
        width={size}
        height={size}
        className="rounded-full object-cover"
        style={{ height: size, width: size }}
      />
    );
  }
  return (
    <span
      className="grid place-items-center rounded-full bg-emerald-900 font-bold text-emerald-300"
      style={{ fontSize: size * 0.42, height: size, width: size }}
    >
      {(user.name ?? "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

const TABS = [
  { href: "/app", label: "Feed" },
  { href: "/app/events", label: "Events" },
  { href: "/app/collabs", label: "Collabs" },
  { href: "/app/messages", label: "Messages" },
  { href: "/app/profile", label: "Profile" },
];

function HeaderSearch({ token }: { token: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [type, setType] = useState<"all" | "influencer" | "brand">("all");
  const [results, setResults] = useState<import("@/lib/api").PublicUser[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!token || !q.trim()) {
        setResults([]);
        return;
      }
      try {
        const { users } = await api.searchUsers(token, q.trim(), type);
        setResults(users);
      } catch {
        // ignore
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, token, type]);

  function close() {
    setOpen(false);
    setQ("");
    setType("all");
    setResults([]);
  }

  return (
    <div className="relative">
      {open ? (
        <div className="flex items-center gap-2">
          <div className="flex flex-col gap-2">
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && close()}
              placeholder="Search people…"
              className="w-44 rounded-full border border-white/15 bg-zinc-900 px-4 py-1.5 text-sm text-white placeholder-zinc-500 outline-none transition-all focus:w-64 focus:border-emerald-400/60 sm:w-56"
            />
            <div className="flex items-center gap-1">
              {([
                ["all", "All"],
                ["influencer", "Influencers"],
                ["brand", "Brands"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setType(value)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    type === value
                      ? "border-emerald-400/70 bg-emerald-400/15 text-emerald-300"
                      : "border-white/10 text-zinc-400 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <button onClick={close} className="text-zinc-500 hover:text-white" aria-label="Close search">
            ✕
          </button>
        </div>
      ) : (
        <button
          onClick={() => setOpen(true)}
          aria-label="Search"
          className="grid h-9 w-9 place-items-center rounded-full border border-white/15 text-zinc-400 transition hover:border-white/30 hover:text-white"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </button>
      )}
      {open && results.length > 0 && (
        <div className="absolute right-0 top-11 z-50 w-72 overflow-hidden rounded-xl border border-white/10 bg-zinc-900 shadow-2xl">
          {results.map((u) => (
            <button
              key={u.id}
              onClick={() => {
                close();
                router.push(`/app/u/${u.id}`);
              }}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-white/5"
            >
              <UserAvatar user={u} size={34} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold text-white">@{u.handle}</span>
                <span className="block truncate text-xs text-zinc-500">
                  {u.bio || (u.accountType === "brand" ? "Brand account" : u.accountType === "both" ? "Influencer + brand" : "Influencer")}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AppShell({ user, children }: { user: User | null; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  function logout() {
    session.clear();
    router.push("/");
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-zinc-950/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/app" className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-400 font-black text-zinc-950">
              OC
            </span>
            <span className="hidden text-lg font-bold tracking-tight text-white sm:block">One Collab</span>
          </Link>
          <nav className="flex items-center gap-1 sm:gap-2">
            {TABS.map((t) => {
              const active = t.href === "/app" ? pathname === "/app" : pathname.startsWith(t.href);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    active ? "bg-emerald-400/15 text-emerald-300" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {t.label}
                </Link>
              );
            })}
            {user?.role === "admin" && (
              <Link
                href="/admin"
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                  pathname.startsWith("/admin") ? "bg-amber-400/15 text-amber-300" : "text-amber-400/80 hover:text-amber-300"
                }`}
              >
                Admin
              </Link>
            )}
          </nav>
          <div className="flex items-center gap-3">
            <Link
              href="/app/create"
              aria-label="Create post"
              title="Create post"
              className="grid h-9 w-9 place-items-center rounded-full bg-emerald-400 text-zinc-950 transition hover:bg-emerald-300"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </Link>
            <HeaderSearch token={session.token} />
            {user && (
              <Link href="/app/profile" title={`@${user.handle}`}>
                <span className="block rounded-full border-2 border-emerald-400/70 p-0.5">
                  <UserAvatar user={user} size={32} />
                </span>
              </Link>
            )}
            <button onClick={logout} className="text-sm text-zinc-500 transition hover:text-zinc-300">
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex justify-center py-20">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="my-4 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300">
      {message}
    </p>
  );
}
