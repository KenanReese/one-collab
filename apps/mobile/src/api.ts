import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

/**
 * Resolve the API base URL:
 * 1. EXPO_PUBLIC_OC_API_URL env var if set
 * 2. The Metro bundler host (your dev machine's LAN IP) on port 4000
 * 3. localhost fallback
 */
function resolveBase(): string {
  const env = process.env.EXPO_PUBLIC_OC_API_URL;
  if (env) return env;
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(":")[0];
    return `http://${host}:4000`;
  }
  return "http://localhost:4000";
}

export const API_BASE = resolveBase();

export type User = {
  id: string;
  name: string;
  handle: string;
  email: string;
  balanceCents: number;
};

export type HistoryEvent = { type: string; userId: string; note: string; at: string };

export type Collab = {
  id: string;
  title: string;
  description: string;
  amountCents: number;
  depositCents: number;
  scheduledAt: string;
  location: string;
  status: "proposed" | "accepted" | "funded" | "completed" | "cancelled";
  role: "payer" | "payee";
  payer: { id: string; name: string; email: string };
  payee: { id: string; name: string; email: string };
  checkins: { payer: string | null; payee: string | null };
  myCheckinToken: string | null;
  payment: { heldCents: number; releasedAt: string | null; refundedAt: string | null };
  createdAt: string;
  history: HistoryEvent[];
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
    res = await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? "GET",
      headers: {
        "content-type": "application/json",
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, `Can't reach the One Collab API at ${API_BASE}. Is it running?`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? "Request failed.");
  return data as T;
}

export const api = {
  register: (body: { name: string; email: string; password: string }) =>
    request<{ token: string; user: User }>("/api/auth/register", { method: "POST", body }),
  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: User }>("/api/auth/login", { method: "POST", body }),
  me: (token: string) => request<{ user: User }>("/api/users/me", { token }),
  collabs: (token: string) => request<{ collabs: Collab[] }>("/api/collabs", { token }),
  collab: (token: string, id: string) => request<{ collab: Collab }>(`/api/collabs/${id}`, { token }),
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
  action: (token: string, id: string, action: "accept" | "fund" | "cancel") =>
    request<{ collab: Collab }>(`/api/collabs/${id}/${action}`, { method: "POST", token }),
  checkin: (token: string, id: string, scannedToken: string) =>
    request<{ collab: Collab }>(`/api/collabs/${id}/checkin`, {
      method: "POST",
      token,
      body: { token: scannedToken },
    }),
};

const TOKEN_KEY = "oc_token";

export const session = {
  load: () => AsyncStorage.getItem(TOKEN_KEY),
  save: (token: string) => AsyncStorage.setItem(TOKEN_KEY, token),
  clear: () => AsyncStorage.removeItem(TOKEN_KEY),
};

export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
