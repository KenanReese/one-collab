const BASE = process.env.NEXT_PUBLIC_OC_API_URL ?? "http://localhost:4000";

export type User = {
  id: string;
  name: string;
  handle: string;
  email: string;
  balanceCents: number;
  bio?: string;
  avatarUrl?: string | null;
  accountType?: "influencer" | "brand" | "both";
  role?: "user" | "admin";
  kycStatus?: "not_started" | "pending" | "verified" | "rejected";
  kycSubmittedAt?: string | null;
};

export type KycSubmission = {
  legalName: string;
  dob: string;
  country: string;
  idNumberLast4: string;
};

export type PublicUser = {
  id: string;
  name: string;
  handle: string;
  email: string;
  bio: string;
  avatarUrl: string | null;
  accountType: "influencer" | "brand" | "both";
  createdAt: string;
};

export type ReactionKind = "like" | "heart" | "sad";

export type ReactionSummary = {
  reactions: Record<ReactionKind, number>;
  myReaction: ReactionKind | null;
};

export type Post = {
  id: string;
  imageUrl: string;
  mediaType: "image" | "video";
  caption: string;
  overlays: PostOverlays;
  createdAt: string;
  isMine: boolean;
  isFollowing?: boolean;
  user: PublicUser;
  reactions: Record<ReactionKind, number>;
  myReaction: ReactionKind | null;
  commentCount: number;
};

export type Comment = {
  id: string;
  postId: string;
  body: string;
  mine: boolean;
  createdAt: string;
  user: PublicUser;
};

export type Profile = {
  user: PublicUser;
  followers: number;
  following: number;
  postCount: number;
  isFollowing: boolean;
  isMe: boolean;
  posts: Post[];
};

export type Message = {
  id: string;
  senderId: string;
  recipientId: string;
  body: string;
  mine: boolean;
  media?: { url: string; type: "image" | "video" | "gif" } | null;
  story?: { id: string; mediaUrl: string; mediaType: "image" | "video" } | null;
  createdAt: string;
};

export type ChatCallType = "voice" | "video";
export type ChatCallInvite = {
  v: 2;
  callId: string;
  type: ChatCallType;
  room: string;
  startedAt: string;
};
export type ChatCallEventKind = "joined" | "missed";
export type ChatCallEvent = {
  v: 2;
  kind: ChatCallEventKind;
  type: ChatCallType;
  callId?: string;
  room?: string;
  at: string;
};
export type ChatCallSession = {
  id: string;
  callerId: string;
  calleeId: string;
  room: string;
  type: ChatCallType;
  status: "ringing" | "joined" | "ended" | "missed";
  provider: string;
  joinUrl: string;
  createdAt: string;
  joinedAt: string | null;
  endedAt: string | null;
};

const CALL_INVITE_PREFIX = "OC_CALL_INVITE:";
const CALL_EVENT_PREFIX = "OC_CALL_EVENT:";

export type Conversation = { user: PublicUser; lastMessage: Message };

export type Ticket = {
  id: string;
  eventId: string;
  priceCents: number;
  status: "pending" | "paid" | "redeemed" | "refunded";
  qrToken: string | null;
  redeemedAt: string | null;
  createdAt: string;
  event?: { id: string; title: string; startsAt: string; location: string };
};

export type OCEvent = {
  id: string;
  title: string;
  description: string;
  imageUrl: string | null;
  startsAt: string;
  location: string;
  priceCents: number;
  gatePriceCents: number | null;
  capacity: number | null;
  sold: number;
  soldOut: boolean;
  isHost: boolean;
  host: PublicUser;
  myTicket: Ticket | null;
  createdAt: string;
};

export type BuyTicketResult = {
  paid: boolean;
  clientSecret: string | null;
  publishableKey: string | null;
  ticket: Ticket;
  event: OCEvent;
};

export type StorySticker = { emoji: string; x: number; y: number };

export type MusicStyle = "card" | "pill" | "hidden";

export type TextStyleKey = "classic" | "bar" | "accent" | "neon" | "mono" | "serif";

export type TextLayer = { text: string; style: TextStyleKey; x: number; y: number; scale: number; rotate: number };

export type PostOverlays = { stickers: StorySticker[]; texts: TextLayer[] } | null;

export type Track = {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  previewUrl: string;
  durationMs?: number | null;
};

export type GifResult = { id: string; url: string; previewUrl: string };

export type Story = {
  id: string;
  mediaUrl: string;
  mediaType: "image" | "video";
  caption: string;
  stickers: StorySticker[];
  music: string | null;
  track: Track | null;
  musicStyle: MusicStyle;
  textLayers: TextLayer[];
  mine: boolean;
  viewCount: number;
  createdAt: string;
};

export type StoryGroup = { user: PublicUser; stories: Story[] };

export type StoryViewerEntry = { user: PublicUser; viewedAt: string };

export type Dispute = {
  openedBy: string;
  reason: string;
  openedAt: string;
  resolution: "refund" | "release" | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
};

export type CampaignState = {
  brief: string | null;
  platform: string | null;
  draftUrl: string | null;
  draftNotes: string | null;
  draftStatus: "pending" | "pending_review" | "approved" | "changes_requested";
  draftFeedback: string | null;
  draftSubmittedAt: string | null;
  draftReviewedAt: string | null;
  draftReviewedBy: string | null;
  deliverableUrl: string | null;
  deliverableNotes: string | null;
  deliveredAt: string | null;
  deliveredBy: string | null;
  reviewFeedback: string | null;
  approvals: { payer: boolean; payee: boolean };
};

export type Collab = {
  id: string;
  title: string;
  description: string;
  amountCents: number;
  depositCents: number;
  scheduledAt: string;
  location: string;
  workflow: "in_person" | "brand_deal";
  campaign: CampaignState | null;
  status: "proposed" | "terms_proposed" | "accepted" | "funded" | "completed" | "cancelled" | "disputed";
  role: "payer" | "payee";
  payer: { id: string; name: string; handle: string; email: string };
  payee: { id: string; name: string; handle: string; email: string };
  checkins: { payer: string | null; payee: string | null };
  myCheckinToken: string | null;
  payment: {
    provider: string | null;
    heldCents: number;
    releasedAt: string | null;
    refundedAt: string | null;
    feeCents: number;
  };
  dispute: Dispute | null;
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

export type AdminStats = {
  users: number;
  posts: number;
  comments: number;
  events: number;
  ticketsSold: number;
  collabs: { total: number; funded: number; disputed: number; completed: number };
  escrowHeldCents: number;
  feesEarnedCents: number;
  volumeCents: number;
};

export type AdminPost = {
  id: string;
  imageUrl: string;
  caption: string;
  createdAt: string;
  commentCount: number;
  reactionCount: number;
  user: { id: string; name: string; handle: string; email: string };
};

export type AdminCollabTx = {
  id: string;
  title: string;
  amountCents: number;
  status: Collab["status"];
  heldCents: number;
  feeCents: number;
  disputeReason: string | null;
  payer: { name: string; email: string };
  payee: { name: string; email: string };
  createdAt: string;
};

export type AdminTicketTx = {
  id: string;
  eventTitle: string;
  priceCents: number;
  status: Ticket["status"];
  buyer: { name: string; email: string };
  hostName: string;
  createdAt: string;
  redeemedAt: string | null;
};

export type AdminUser = {
  id: string;
  name: string;
  handle: string;
  email: string;
  role: string;
  balanceCents: number;
  hasPayouts: boolean;
  postCount: number;
  createdAt: string;
};

export type WalletTransaction = {
  id: string;
  type: "add" | "withdraw";
  amountCents: number;
  note: string;
  createdAt: string;
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function uploadMediaWithProgress(
  token: string,
  mediaBase64: string,
  onProgress?: (percent: number) => void
): Promise<{ url: string; mediaType: "image" | "video" | "gif" }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BASE}/api/uploads/media`);
    xhr.setRequestHeader("content-type", "application/json");
    if (token) xhr.setRequestHeader("authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (!onProgress || !event.lengthComputable) return;
      onProgress(Math.min(99, Math.max(0, Math.round((event.loaded / event.total) * 100))));
    };

    xhr.onload = () => {
      let data: { url?: string; mediaType?: "image" | "video" | "gif"; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText || "{}") as { url?: string; mediaType?: "image" | "video" | "gif"; error?: string };
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300 && data.url && data.mediaType) {
        onProgress?.(100);
        resolve({ url: data.url, mediaType: data.mediaType });
        return;
      }
      reject(new ApiError(xhr.status || 0, data.error ?? "Request failed."));
    };

    xhr.onerror = () => {
      reject(new ApiError(0, "Can't reach the One Collab API. Is it running on " + BASE + "?"));
    };

    xhr.send(JSON.stringify({ mediaBase64 }));
  });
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
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? "Request failed.");
  return data as T;
}

export const api = {
  register: (body: { name: string; email: string; password: string; kyc?: KycSubmission }) =>
    request<{ token: string; user: User }>("/api/auth/register", { method: "POST", body }),
  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: User }>("/api/auth/login", { method: "POST", body }),
  me: (token: string) => request<{ user: User }>("/api/users/me", { token }),
  updateMe: (
    token: string,
    body: { bio?: string; name?: string; handle?: string; avatarBase64?: string; accountType?: "influencer" | "brand" | "both" }
  ) =>
    request<{ user: User }>("/api/users/me", { method: "PATCH", token, body }),
  changePassword: (token: string, body: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>("/api/users/me/password", { method: "POST", token, body }),
  walletAdd: (token: string, amountCents: number) =>
    request<{ user: User }>("/api/wallet/add", { method: "POST", token, body: { amountCents } }),
  walletWithdraw: (token: string, amountCents: number) =>
    request<{ user: User }>("/api/wallet/withdraw", { method: "POST", token, body: { amountCents } }),
  walletTransactions: (token: string, limit = 100) =>
    request<{ transactions: WalletTransaction[] }>(`/api/wallet/transactions?limit=${limit}`, { token }),
  searchUsers: (token: string, q: string, type: "all" | "influencer" | "brand" = "all") =>
    request<{ users: PublicUser[] }>(
      `/api/users/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}`,
      { token }
    ),

  // social
  feed: (token: string, scope: "all" | "following" = "all") =>
    request<{ posts: Post[] }>(`/api/feed?scope=${scope}`, { token }),
  createPost: (
    token: string,
    body: { imageBase64: string; caption?: string; stickers?: StorySticker[]; textLayers?: TextLayer[] }
  ) => request<{ post: Post }>("/api/posts", { method: "POST", token, body }),
  deletePost: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/posts/${id}`, { method: "DELETE", token }),
  react: (token: string, postId: string, kind: ReactionKind) =>
    request<ReactionSummary>(`/api/posts/${postId}/react`, { method: "POST", token, body: { kind } }),
  comments: (token: string, postId: string) =>
    request<{ comments: Comment[] }>(`/api/posts/${postId}/comments`, { token }),
  addComment: (token: string, postId: string, body: string) =>
    request<{ comment: Comment }>(`/api/posts/${postId}/comments`, { method: "POST", token, body: { body } }),
  submitKyc: (token: string, kyc: KycSubmission) =>
    request<{ user: User }>("/api/users/me/kyc", { method: "POST", token, body: { kyc } }),
  profile: (token: string, userId: string) => request<Profile>(`/api/profiles/${userId}`, { token }),
  follow: (token: string, userId: string) =>
    request<Profile>(`/api/profiles/${userId}/follow`, { method: "POST", token }),
  unfollow: (token: string, userId: string) =>
    request<Profile>(`/api/profiles/${userId}/unfollow`, { method: "POST", token }),
  uploadMedia: (token: string, mediaBase64: string, onProgress?: (percent: number) => void) =>
    uploadMediaWithProgress(token, mediaBase64, onProgress),

  // stories
  stories: (token: string) => request<{ groups: StoryGroup[] }>("/api/stories", { token }),
  createStory: (
    token: string,
    body: {
      mediaBase64: string;
      caption?: string;
      stickers?: StorySticker[];
      music?: string;
      track?: Track | null;
      musicStyle?: MusicStyle;
      textLayers?: TextLayer[];
    }
  ) => request<{ story: Story }>("/api/stories", { method: "POST", token, body }),
  searchMusic: (token: string, q: string) =>
    request<{ tracks: Track[] }>(`/api/music/search?q=${encodeURIComponent(q)}`, { token }),
  searchGifs: (token: string, q: string) =>
    request<{ gifs: GifResult[] }>(`/api/gifs/search?q=${encodeURIComponent(q)}`, { token }),
  deleteStory: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/stories/${id}`, { method: "DELETE", token }),
  viewStory: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/stories/${id}/view`, { method: "POST", token }),
  storyViewers: (token: string, id: string) =>
    request<{ viewers: StoryViewerEntry[] }>(`/api/stories/${id}/views`, { token }),
  replyToStory: (token: string, id: string, body: string) =>
    request<{ message: Message }>(`/api/stories/${id}/reply`, { method: "POST", token, body: { body } }),

  // messages
  conversations: (token: string) => request<{ conversations: Conversation[] }>("/api/messages", { token }),
  thread: (token: string, userId: string) => request<{ messages: Message[] }>(`/api/messages/${userId}`, { token }),
  sendMessage: (
    token: string,
    userId: string,
    payload: { body?: string; mediaBase64?: string; mediaUrl?: string; mediaType?: "image" | "video" | "gif" }
  ) =>
    request<{ message: Message }>(`/api/messages/${userId}`, { method: "POST", token, body: payload }),
  startCall: (token: string, peerId: string, type: ChatCallType) =>
    request<{ call: ChatCallSession }>("/api/calls/start", { method: "POST", token, body: { peerId, type } }),
  joinCall: (token: string, callId: string) =>
    request<{ call: ChatCallSession }>(`/api/calls/${callId}/join`, { method: "POST", token }),
  endCall: (token: string, callId: string, status: "ended" | "missed" = "ended") =>
    request<{ call: ChatCallSession }>(`/api/calls/${callId}/end`, { method: "POST", token, body: { status } }),

  // events & tickets
  events: (token: string) => request<{ events: OCEvent[] }>("/api/events", { token }),
  createEvent: (
    token: string,
    body: {
      title: string;
      description?: string;
      imageBase64?: string;
      startsAt: string;
      location?: string;
      priceCents: number;
      gatePriceCents?: number | null;
      capacity?: number | null;
    }
  ) => request<{ event: OCEvent }>("/api/events", { method: "POST", token, body }),
  buyTicket: (token: string, eventId: string) =>
    request<BuyTicketResult>(`/api/events/${eventId}/tickets`, { method: "POST", token }),
  confirmTicket: (token: string, ticketId: string) =>
    request<{ paid: boolean; ticket: Ticket; event: OCEvent }>(`/api/tickets/${ticketId}/confirm`, {
      method: "POST",
      token,
    }),

  // collabs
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
      workflow?: "in_person" | "brand_deal";
      campaignBrief?: string;
      contentPlatform?: string;
    }
  ) => request<{ collab: Collab }>("/api/collabs", { method: "POST", token, body }),
  action: (token: string, id: string, action: "accept" | "cancel") =>
    request<{ collab: Collab }>(`/api/collabs/${id}/${action}`, { method: "POST", token }),
  proposeCollabTerms: (
    token: string,
    id: string,
    body: {
      title: string;
      description?: string;
      amountCents: number;
      depositCents?: number;
      scheduledAt: string;
      location?: string;
      campaignBrief?: string;
      contentPlatform?: string;
    }
  ) => request<{ collab: Collab }>(`/api/collabs/${id}/terms`, { method: "POST", token, body }),
  acceptCollabTerms: (token: string, id: string) =>
    request<{ collab: Collab }>(`/api/collabs/${id}/terms/accept`, { method: "POST", token }),
  fund: (token: string, id: string) => request<FundResult>(`/api/collabs/${id}/fund`, { method: "POST", token }),
  fundConfirm: (token: string, id: string) =>
    request<{ funded: boolean; collab: Collab }>(`/api/collabs/${id}/fund/confirm`, { method: "POST", token }),
  openDispute: (token: string, id: string, reason: string) =>
    request<{ collab: Collab }>(`/api/collabs/${id}/dispute`, { method: "POST", token, body: { reason } }),
  withdrawDispute: (token: string, id: string) =>
    request<{ collab: Collab }>(`/api/collabs/${id}/dispute/withdraw`, { method: "POST", token }),
  resolveDispute: (token: string, id: string, outcome: "refund" | "release") =>
    request<{ collab: Collab }>(`/api/collabs/${id}/dispute/resolve`, { method: "POST", token, body: { outcome } }),
  shareCampaignContent: (token: string, id: string, body: { deliverableUrl: string; deliverableNotes?: string }) =>
    request<{ collab: Collab }>(`/api/collabs/${id}/campaign/share`, { method: "POST", token, body }),
  submitCampaignDraft: (token: string, id: string, body: { draftUrl: string; draftNotes?: string }) =>
    request<{ collab: Collab }>(`/api/collabs/${id}/campaign/draft`, { method: "POST", token, body }),
  reviewCampaignDraft: (
    token: string,
    id: string,
    body: { approved: boolean; feedback?: string }
  ) => request<{ collab: Collab }>(`/api/collabs/${id}/campaign/draft/review`, { method: "POST", token, body }),
  verifyCampaignContent: (
    token: string,
    id: string,
    body: { approved: boolean; feedback?: string }
  ) => request<{ collab: Collab }>(`/api/collabs/${id}/campaign/verify`, { method: "POST", token, body }),

  // payments
  paymentsConfig: () => request<PaymentsConfig>("/api/payments/config"),
  payoutStatus: (token: string) => request<PayoutStatus>("/api/payments/status", { token }),
  connectPayouts: (token: string, returnUrl: string) =>
    request<{ url: string }>("/api/payments/connect", { method: "POST", token, body: { returnUrl } }),
  accountSession: (token: string) =>
    request<{ clientSecret: string }>("/api/payments/account-session", { method: "POST", token }),

  // admin
  adminStats: (token: string) => request<AdminStats>("/api/admin/stats", { token }),
  adminPosts: (token: string) => request<{ posts: AdminPost[] }>("/api/admin/posts", { token }),
  adminDeletePost: (token: string, id: string) =>
    request<{ ok: boolean }>(`/api/admin/posts/${id}`, { method: "DELETE", token }),
  adminTransactions: (token: string) =>
    request<{ collabs: AdminCollabTx[]; tickets: AdminTicketTx[] }>("/api/admin/transactions", { token }),
  adminUsers: (token: string) => request<{ users: AdminUser[] }>("/api/admin/users", { token }),
  adminResolve: (token: string, id: string, outcome: "refund" | "release") =>
    request<{ collab: Collab }>(`/api/admin/collabs/${id}/resolve`, { method: "POST", token, body: { outcome } }),
};

export function makeCallRoomId(peerId: string) {
  const suffix = Math.random().toString(36).slice(2, 8);
  return `oc-${peerId.slice(0, 8)}-${Date.now().toString(36)}-${suffix}`;
}

export function makeCallUrl(room: string, type: ChatCallType) {
  const safeRoom = encodeURIComponent(room.toLowerCase());
  const config =
    type === "voice"
      ? "#config.prejoinPageEnabled=false&config.startWithAudioMuted=false&config.startWithVideoMuted=true"
      : "#config.prejoinPageEnabled=false";
  return `https://meet.jit.si/${safeRoom}${config}`;
}

export function buildCallInviteBody(type: ChatCallType, callId: string, room: string, startedAt = new Date().toISOString()) {
  const payload: ChatCallInvite = {
    v: 2,
    callId,
    type,
    room,
    startedAt,
  };
  return `${CALL_INVITE_PREFIX}${JSON.stringify(payload)}`;
}

export function parseCallInvite(body: string | null | undefined): ChatCallInvite | null {
  if (!body || !body.startsWith(CALL_INVITE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(body.slice(CALL_INVITE_PREFIX.length)) as Record<string, unknown>;
    if (
      parsed?.v === 2 &&
      (parsed.type === "voice" || parsed.type === "video") &&
      typeof parsed.callId === "string" &&
      typeof parsed.room === "string" &&
      typeof parsed.startedAt === "string"
    ) {
      return {
        v: 2,
        callId: parsed.callId,
        type: parsed.type,
        room: parsed.room,
        startedAt: parsed.startedAt,
      };
    }
    if (
      parsed?.v === 1 &&
      (parsed.type === "voice" || parsed.type === "video") &&
      typeof parsed.room === "string" &&
      typeof parsed.startedAt === "string"
    ) {
      return {
        v: 2,
        callId: parsed.room,
        type: parsed.type,
        room: parsed.room,
        startedAt: parsed.startedAt,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function buildCallEventBody(
  kind: ChatCallEventKind,
  type: ChatCallType,
  callId: string,
  room?: string
) {
  const payload: ChatCallEvent = {
    v: 2,
    kind,
    type,
    callId,
    room,
    at: new Date().toISOString(),
  };
  return `${CALL_EVENT_PREFIX}${JSON.stringify(payload)}`;
}

export function parseCallEvent(body: string | null | undefined): ChatCallEvent | null {
  if (!body || !body.startsWith(CALL_EVENT_PREFIX)) return null;
  try {
    const parsed = JSON.parse(body.slice(CALL_EVENT_PREFIX.length)) as Record<string, unknown>;
    if (
      parsed?.v === 2 &&
      (parsed.kind === "joined" || parsed.kind === "missed") &&
      (parsed.type === "voice" || parsed.type === "video") &&
      typeof parsed.callId === "string" &&
      typeof parsed.at === "string"
    ) {
      return {
        v: 2,
        kind: parsed.kind,
        type: parsed.type,
        callId: parsed.callId,
        room: typeof parsed.room === "string" ? parsed.room : undefined,
        at: parsed.at,
      };
    }
    if (
      parsed?.v === 1 &&
      (parsed.kind === "joined" || parsed.kind === "missed") &&
      (parsed.type === "voice" || parsed.type === "video") &&
      typeof parsed.room === "string" &&
      typeof parsed.at === "string"
    ) {
      return {
        v: 2,
        kind: parsed.kind,
        type: parsed.type,
        callId: parsed.room,
        room: parsed.room,
        at: parsed.at,
      };
    }
  } catch {
    return null;
  }
  return null;
}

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

/** Resolve server-relative upload URLs (e.g. /uploads/x.jpg) to absolute. */
export const absUrl = (url: string | null | undefined) =>
  url ? (url.startsWith("/") ? `${BASE}${url}` : url) : null;

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
