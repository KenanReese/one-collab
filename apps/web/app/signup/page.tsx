"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, session } from "@/lib/api";
import { Nav, Footer } from "@/components/chrome";

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    legalName: "",
    dob: "",
    country: "US",
    idNumberLast4: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { token, user } = await api.register({
        name: form.name,
        email: form.email,
        password: form.password,
        kyc: {
          legalName: form.legalName,
          dob: form.dob,
          country: form.country.toUpperCase(),
          idNumberLast4: form.idNumberLast4,
        },
      });
      session.save(token);
      router.push(user.kycStatus === "verified" ? "/app" : "/kyc");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Nav cta={false} />
      <main className="flex flex-1 items-center justify-center px-6 py-16">
        <div className="w-full max-w-md">
          <h1 className="text-3xl font-bold text-white">Create your account</h1>
          <p className="mt-2 text-zinc-400">
            Free to join. Complete a quick identity check so brands and creators can collaborate safely.
          </p>
          <form onSubmit={submit} className="mt-8 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Account</p>
            <Field
              label="Full name"
              value={form.name}
              onChange={(v) => setForm({ ...form, name: v })}
              placeholder="Ava Artist"
            />
            <Field
              label="Email"
              type="email"
              value={form.email}
              onChange={(v) => setForm({ ...form, email: v })}
              placeholder="you@example.com"
            />
            <Field
              label="Password"
              type="password"
              value={form.password}
              onChange={(v) => setForm({ ...form, password: v })}
              placeholder="••••••••"
            />
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">KYC verification</p>
              <p className="mt-1 text-xs text-zinc-400">
                We use this to reduce fraud and protect payouts. Only your last 4 ID digits are stored.
              </p>
              <div className="mt-3 space-y-3">
                <Field
                  label="Legal name (as on ID)"
                  value={form.legalName}
                  onChange={(v) => setForm({ ...form, legalName: v })}
                  placeholder="Ava Marie Artist"
                />
                <Field
                  label="Date of birth"
                  type="date"
                  value={form.dob}
                  onChange={(v) => setForm({ ...form, dob: v })}
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label="Country code"
                    value={form.country}
                    onChange={(v) => setForm({ ...form, country: v.toUpperCase().slice(0, 2) })}
                    placeholder="US"
                    maxLength={2}
                  />
                  <Field
                    label="ID number (last 4)"
                    value={form.idNumberLast4}
                    onChange={(v) => setForm({ ...form, idNumberLast4: v.replace(/\D/g, "").slice(0, 4) })}
                    placeholder="1234"
                    inputMode="numeric"
                    maxLength={4}
                  />
                </div>
              </div>
            </div>
            {error && (
              <p className="rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-emerald-400 py-3 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
            >
              {busy ? "Creating account…" : "Sign up"}
            </button>
          </form>
          <p className="mt-6 text-center text-sm text-zinc-400">
            Already on One Collab?{" "}
            <Link href="/login" className="text-emerald-400 hover:underline">
              Log in
            </Link>
          </p>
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
  placeholder,
  maxLength,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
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
        placeholder={placeholder}
        maxLength={maxLength}
        inputMode={inputMode}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-zinc-500 outline-none transition focus:border-emerald-400/60"
      />
    </label>
  );
}
