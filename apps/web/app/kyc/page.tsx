"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, session, type KycSubmission, type User } from "@/lib/api";
import { Nav, Footer } from "@/components/chrome";

export default function KycPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [form, setForm] = useState<KycSubmission>({ legalName: "", dob: "", country: "US", idNumberLast4: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const token = session.token;
    if (!token) {
      router.push("/login");
      return;
    }
    api
      .me(token)
      .then(({ user }) => {
        if (user.kycStatus === "verified") {
          router.push("/app");
          return;
        }
        setUser(user);
      })
      .catch(() => {
        session.clear();
        router.push("/login");
      });
  }, [router]);

  useEffect(() => {
    if (user?.kycStatus === "verified") router.push("/app");
  }, [router, user]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const token = session.token;
    if (!token) return;
    setError(null);
    setBusy(true);
    try {
      const { user } = await api.submitKyc(token, form);
      setUser(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit KYC.");
    } finally {
      setBusy(false);
    }
  }

  const status = user?.kycStatus ?? "not_started";

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Nav cta={false} />
      <main className="flex flex-1 items-center justify-center px-6 py-16">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/5 p-6">
          <h1 className="text-2xl font-bold text-white">Identity verification required</h1>
          <p className="mt-2 text-sm text-zinc-400">
            You must complete KYC and get verified before accessing the app.
          </p>
          <p className="mt-3 rounded-lg border border-white/10 bg-zinc-900/80 px-3 py-2 text-sm">
            Status:{" "}
            <span className="font-semibold text-emerald-300">
              {status === "rejected" ? "Rejected — resubmit required" : status === "pending" ? "Pending review" : "Not started"}
            </span>
          </p>
          {status === "pending" && (
            <p className="mt-2 text-xs text-zinc-500">
              Your verification is under review. You can resubmit if any details changed.
            </p>
          )}
          {status === "rejected" && (
            <p className="mt-2 text-xs text-red-300">Previous verification failed. Please resubmit your KYC details.</p>
          )}
          <form onSubmit={submit} className="mt-5 space-y-3">
            <Field label="Legal name (as on ID)" value={form.legalName} onChange={(v) => setForm({ ...form, legalName: v })} />
            <Field label="Date of birth" type="date" value={form.dob} onChange={(v) => setForm({ ...form, dob: v })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Country code"
                value={form.country}
                onChange={(v) => setForm({ ...form, country: v.toUpperCase().slice(0, 2) })}
                maxLength={2}
              />
              <Field
                label="ID number (last 4)"
                value={form.idNumberLast4}
                onChange={(v) => setForm({ ...form, idNumberLast4: v.replace(/\D/g, "").slice(0, 4) })}
                inputMode="numeric"
                maxLength={4}
              />
            </div>
            {error && <p className="rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-emerald-400 py-3 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
            >
              {busy ? "Submitting…" : "Submit KYC"}
            </button>
            <button
              type="button"
              onClick={() => {
                session.clear();
                router.push("/login");
              }}
              className="w-full rounded-xl border border-white/15 py-3 font-semibold text-zinc-300 transition hover:bg-white/5"
            >
              Log out
            </button>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  maxLength,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  maxLength?: number;
  inputMode?: "text" | "search" | "email" | "tel" | "url" | "none" | "numeric" | "decimal";
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-zinc-300">{label}</span>
      <input
        type={type}
        required
        value={value}
        maxLength={maxLength}
        inputMode={inputMode}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-zinc-500 outline-none transition focus:border-emerald-400/60"
      />
    </label>
  );
}
