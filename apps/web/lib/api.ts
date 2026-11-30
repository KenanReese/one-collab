const BASE = process.env.NEXT_PUBLIC_OC_API_URL ?? "http://localhost:4000";

export type User = {
  id: string;
  name: string;
  handle: string;
  email: string;
  balanceCents: number;
};

export type Collab = {
  id: string;
  title: string;
  description: string;
  amountCents: number;
  depositCents: number;
  scheduledAt: string;
  location: string;
  status: "proposed" | "accepted" | "funded" | "completed" | "cancelled" | "disputed";
  role: "payer" | "payee";
  payer: { name: string; email: string };
  payee: { name: string; email: string };
  checkins: { payer: string | null; payee: string | null };
  myCheckinToken: string | null;
  payment: {
    provider: string | null;
    heldCents: number;
    releasedAt: string | null;
    refundedAt: string | null;
    feeCents: number;
  };
};

export type PaymentsConfig = {
  provider: "mock" | "stripe";
  publishableKey: string | null;
  platformFeePct: number;
};

export type PayoutStatus = {
  provider: "mock" | "stripe";
  ready: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
};

export type FundResult = {
  funded: boolean;
  clientSecret: string | null;
  publishableKey: string | null;
  collab: Collab;
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  opts: { method?: string; token?: string | null; body?: unknown } = {}
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: opts.method ?? "GET",
      headers: {
        "content-type": "application/json",
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach the One Collab API. Is it running on " + BASE + "?");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Request failed.");
  return data as T;
}

export const api = {
  register: (body: { name: string; email: string; password: string }) =>
    request<{ token: string; user: User }>("/api/auth/register", { method: "POST", body }),
  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: User }>("/api/auth/login", { method: "POST", body }),
  me: (token: string) => request<{ user: User }>("/api/users/me", { token }),
  collabs: (token: string) => request<{ collabs: Collab[] }>("/api/collabs", { token }),
  createCollab: (
    token: string,
    body: {
      payeeEmail: string;
      title: string;
      description?: string;
      amountCents: number;
      depositCents?: number;
      scheduledAt: string;
      location?: string;
    }
  ) => request<{ collab: Collab }>("/api/collabs", { method: "POST", token, body }),
  action: (token: string, id: string, action: "accept" | "cancel") =>
    request<{ collab: Collab }>(`/api/collabs/${id}/${action}`, { method: "POST", token }),
  fund: (token: string, id: string) =>
    request<FundResult>(`/api/collabs/${id}/fund`, { method: "POST", token }),
  fundConfirm: (token: string, id: string) =>
    request<{ funded: boolean; collab: Collab }>(`/api/collabs/${id}/fund/confirm`, { method: "POST", token }),
  paymentsConfig: () => request<PaymentsConfig>("/api/payments/config"),
  payoutStatus: (token: string) => request<PayoutStatus>("/api/payments/status", { token }),
  connectPayouts: (token: string, returnUrl: string) =>
    request<{ url: string }>("/api/payments/connect", { method: "POST", token, body: { returnUrl } }),
  accountSession: (token: string) =>
    request<{ clientSecret: string }>("/api/payments/account-session", { method: "POST", token }),
};

export const session = {
  get token() {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem("oc_token");
  },
  save(token: string) {
    window.localStorage.setItem("oc_token", token);
  },
  clear() {
    window.localStorage.removeItem("oc_token");
  },
};

export const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
