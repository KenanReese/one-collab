"use client";

import { useCallback, useEffect, useState } from "react";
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
  { href: "/app/collabs", label: "Collabs" },
  { href: "/app/messages", label: "Messages" },
  { href: "/app/profile", label: "Profile" },
];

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
            {user && (
              <Link href="/app/profile" title={user.name}>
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
