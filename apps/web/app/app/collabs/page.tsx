"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  api,
  fileToBase64,
  session,
  money,
  type Collab,
  type PaymentsConfig,
  type PayoutStatus,
} from "@/lib/api";
import { AppShell, ErrorNote, Spinner, useAuth } from "@/components/app-shell";
import { CheckoutModal } from "@/components/checkout";
import { PayoutOnboardingModal } from "@/components/payout-onboarding";

const statusStyles: Record<Collab["status"], string> = {
  proposed: "bg-amber-400/15 text-amber-300 border-amber-400/30",
  terms_proposed: "bg-amber-400/15 text-amber-300 border-amber-400/30",
  accepted: "bg-sky-400/15 text-sky-300 border-sky-400/30",
  funded: "bg-emerald-400/15 text-emerald-300 border-emerald-400/30",
  completed: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  cancelled: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
  disputed: "bg-red-400/15 text-red-300 border-red-400/30",
};

export default function CollabsPage() {
  return (
    <Suspense>
      <CollabsInner />
    </Suspense>
  );
}

function CollabsInner() {
  const { user, token, loading, refresh: refreshMe } = useAuth();
  const searchParams = useSearchParams();
  const [collabs, setCollabs] = useState<Collab[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(Boolean(searchParams.get("book")));
  const [payConfig, setPayConfig] = useState<PaymentsConfig | null>(null);
  const [payoutStatus, setPayoutStatus] = useState<PayoutStatus | null>(null);
  const [checkout, setCheckout] = useState<{ clientSecret: string; publishableKey: string; collab: Collab } | null>(null);
  const [onboarding, setOnboarding] = useState(false);
  const [disputeFor, setDisputeFor] = useState<Collab | null>(null);
  const [disputeReason, setDisputeReason] = useState("");
  const [draftFor, setDraftFor] = useState<Collab | null>(null);
  const [draftUrl, setDraftUrl] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [draftReviewFeedback, setDraftReviewFeedback] = useState("");
  const [shareFor, setShareFor] = useState<Collab | null>(null);
  const [deliverableUrl, setDeliverableUrl] = useState("");
  const [deliverableNotes, setDeliverableNotes] = useState("");
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [uploadingTarget, setUploadingTarget] = useState<"draft" | "deliverable" | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ target: "draft" | "deliverable"; percent: number } | null>(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const [{ collabs }, config, status] = await Promise.all([
        api.collabs(token),
        api.paymentsConfig(),
        api.payoutStatus(token),
      ]);
      setCollabs(collabs);
      setPayConfig(config);
      setPayoutStatus(status);
      refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }, [token, refreshMe]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      await refresh();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  }

  async function fund(collab: Collab) {
    if (!token) return;
    try {
      const result = await api.fund(token, collab.id);
      if (result.funded) await refresh();
      else if (result.clientSecret && result.publishableKey) {
        setCheckout({ clientSecret: result.clientSecret, publishableKey: result.publishableKey, collab });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the payment.");
    }
  }

  async function confirmFunding(collabId: string) {
    if (!token) return;
    try {
      await api.fundConfirm(token, collabId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment confirmation failed.");
    }
    setCheckout(null);
    await refresh();
  }

  async function acceptTermsAndFund(collab: Collab) {
    if (!token) return;
    try {
      await api.acceptCollabTerms(token, collab.id);
      await fund(collab);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept terms.");
    }
  }

  async function openDispute() {
    if (!token || !disputeFor || !disputeReason.trim()) return;
    await run(() => api.openDispute(token, disputeFor.id, disputeReason.trim()));
    setDisputeFor(null);
    setDisputeReason("");
  }

  async function shareCampaignContent() {
    if (!token || !shareFor) return;
    if (!deliverableUrl.trim()) {
      setError("Enter the URL where the branded content is posted.");
      return;
    }
    await run(() =>
      api.shareCampaignContent(token, shareFor.id, {
        deliverableUrl: deliverableUrl.trim(),
        deliverableNotes: deliverableNotes.trim() || undefined,
      })
    );
    setShareFor(null);
    setDeliverableUrl("");
    setDeliverableNotes("");
  }

  async function submitCampaignDraft() {
    if (!token || !draftFor) return;
    if (!draftUrl.trim()) {
      setError("Enter a draft preview link for brand review.");
      return;
    }
    await run(() =>
      api.submitCampaignDraft(token, draftFor.id, {
        draftUrl: draftUrl.trim(),
        draftNotes: draftNotes.trim() || undefined,
      })
    );
    setDraftFor(null);
    setDraftUrl("");
    setDraftNotes("");
  }

  async function reviewCampaignDraft(c: Collab, approved: boolean) {
    if (!token) return;
    await run(() =>
      api.reviewCampaignDraft(token, c.id, {
        approved,
        feedback: draftReviewFeedback.trim() || undefined,
      })
    );
    setDraftReviewFeedback("");
  }

  async function verifyCampaign(c: Collab, approved: boolean) {
    if (!token) return;
    await run(() =>
      api.verifyCampaignContent(token, c.id, {
        approved,
        feedback: reviewFeedback.trim() || undefined,
      })
    );
    setReviewFeedback("");
  }

  async function uploadCampaignMedia(file: File, target: "draft" | "deliverable") {
    if (!token) return;
    const mediaTypeOk = ["video/mp4", "video/quicktime", "video/webm", "image/jpeg", "image/png", "image/webp"].includes(
      file.type
    );
    if (!mediaTypeOk) {
      setError("Choose MP4, MOV, WebM, JPG, PNG, or WebP.");
      return;
    }
    const maxBytes = (file.type.startsWith("video/") ? 40 : 8) * 1024 * 1024;
    if (file.size > maxBytes) {
      setError(`File too large (max ${file.type.startsWith("video/") ? 40 : 8} MB).`);
      return;
    }
    setUploadingTarget(target);
    setUploadProgress({ target, percent: 0 });
    try {
      const { url } = await api.uploadMedia(token, await fileToBase64(file), (percent) =>
        setUploadProgress({ target, percent })
      );
      if (target === "draft") setDraftUrl(url);
      else setDeliverableUrl(url);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload file.");
    } finally {
      setUploadingTarget(null);
      setUploadProgress(null);
    }
  }

  const myId = user?.id;

  return (
    <AppShell user={user}>
      {loading ? (
        <Spinner />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-white">Collabs</h1>
              {user && (
                <p className="mt-1 text-zinc-400">
                  OC wallet: <span className="font-semibold text-emerald-400">{money(user.balanceCents)}</span>
                </p>
              )}
            </div>
            <button
              onClick={() => setShowForm((v) => !v)}
              className="rounded-xl bg-emerald-400 px-5 py-2.5 font-semibold text-zinc-950 transition hover:bg-emerald-300"
            >
              {showForm ? "Close" : "Request collab"}
            </button>
          </div>

          <ErrorNote message={error} />

          {payConfig?.provider === "stripe" && payoutStatus && !payoutStatus.payoutsEnabled && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-5">
              <div>
                <p className="font-semibold text-amber-200">Set up payouts to get paid</p>
                <p className="mt-1 text-sm text-amber-200/70">
                  Connect your bank details (takes ~2 minutes) so collab payments have somewhere to land.
                </p>
              </div>
              <button
                onClick={() => setOnboarding(true)}
                className="rounded-xl bg-amber-400 px-5 py-2.5 font-semibold text-zinc-950 transition hover:bg-amber-300"
              >
                Set up payouts
              </button>
            </div>
          )}

          {showForm && (
            <NewCollabForm
              prefillEmail={searchParams.get("book") ?? ""}
              onCreated={() => {
                setShowForm(false);
                refresh();
              }}
              onError={setError}
            />
          )}

          <section className="mt-8 space-y-4">
            {collabs.length === 0 && (
              <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center text-zinc-400">
                No collabs yet. Start one and lock in your first protected booking.
              </div>
            )}
            {collabs.map((c) => (
              <article key={c.id} className="rounded-2xl border border-white/10 bg-white/5 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold text-white">{c.title}</h2>
                    <p className="mt-1 text-sm text-zinc-400">
                      {c.role === "payer" ? `You → @${c.payee.handle}` : `@${c.payer.handle} → You`} ·{" "}
                      {new Date(c.scheduledAt).toLocaleString()} {c.location && `· ${c.location}`}
                    </p>
                    <p className="mt-1 text-xs text-zinc-500">
                      {c.workflow === "brand_deal" ? "Brand content deal" : "In-person meetup"}
                      {c.workflow === "brand_deal" && c.campaign?.platform ? ` · ${c.campaign.platform}` : ""}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide ${statusStyles[c.status]}`}
                  >
                    {c.status}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                  <p className="text-sm text-zinc-300">
                    Total <span className="font-bold text-white">{money(c.amountCents)}</span>
                    {c.payment.heldCents > 0 && (
                      <span className="ml-2 text-emerald-300">({money(c.payment.heldCents)} locked in escrow)</span>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {c.status === "proposed" && c.role === "payee" && (
                      <ActionButton onClick={() => run(() => api.action(token!, c.id, "accept"))}>Accept</ActionButton>
                    )}
                    {c.status === "accepted" && c.role === "payer" && (
                      <ActionButton onClick={() => fund(c)}>Lock deposit</ActionButton>
                    )}
                    {c.status === "terms_proposed" && c.role === "payer" && (
                      <ActionButton onClick={() => acceptTermsAndFund(c)}>Accept terms & lock escrow</ActionButton>
                    )}
                    {c.status === "funded" && (
                      <button
                        onClick={() => setDisputeFor(c)}
                        className="rounded-lg border border-red-400/40 px-4 py-2 text-sm text-red-300 transition hover:bg-red-400/10"
                      >
                        Report a problem
                      </button>
                    )}
                    {["proposed", "terms_proposed", "accepted", "funded"].includes(c.status) && (
                      <button
                        onClick={() => run(() => api.action(token!, c.id, "cancel"))}
                        className="rounded-lg border border-white/15 px-4 py-2 text-sm text-zinc-300 transition hover:bg-white/5"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>

                {c.status === "funded" && (
                  <p className="mt-4 rounded-lg bg-emerald-400/10 px-4 py-3 text-sm text-emerald-300">
                    {c.workflow === "brand_deal"
                      ? "Escrow locked. Influencer submits draft, brand approves, then live link is shared and verified to release payment."
                      : "Deposit locked. Open the One Collab mobile app at the meetup — both of you scan in and the payment releases automatically."}
                  </p>
                )}

                {c.workflow === "brand_deal" && c.status === "funded" && (
                  <div className="mt-4 rounded-lg border border-white/10 bg-zinc-950/60 p-4 text-sm">
                    {!!c.campaign?.brief && <p className="text-zinc-300">Brief: {c.campaign.brief}</p>}
                    <p className="mt-2 text-zinc-400">
                      Draft review:{" "}
                      <span className="font-semibold text-zinc-200">
                        {c.campaign?.draftStatus === "approved"
                          ? "Approved"
                          : c.campaign?.draftStatus === "changes_requested"
                          ? "Changes requested"
                          : c.campaign?.draftStatus === "pending_review"
                          ? "Pending brand review"
                          : "Waiting on influencer draft"}
                      </span>
                    </p>
                    {!!c.campaign?.draftUrl && (
                      <a
                        href={c.campaign.draftUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-block text-emerald-300 underline underline-offset-2"
                      >
                        View draft preview
                      </a>
                    )}
                    {!!c.campaign?.draftFeedback && (
                      <p className="mt-1 text-zinc-400">Draft feedback: {c.campaign.draftFeedback}</p>
                    )}
                    {c.campaign?.deliverableUrl ? (
                      <>
                        <a
                          href={c.campaign.deliverableUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-block text-emerald-300 underline underline-offset-2"
                        >
                          View shared content
                        </a>
                        {!!c.campaign.deliverableNotes && <p className="mt-1 text-zinc-400">Notes: {c.campaign.deliverableNotes}</p>}
                        <p className="mt-2 text-zinc-400">
                          Verification: You{" "}
                          <span className={c.role === "payer" ? (c.campaign.approvals.payer ? "text-emerald-300" : "text-amber-300") : c.campaign.approvals.payee ? "text-emerald-300" : "text-amber-300"}>
                            {c.role === "payer" ? (c.campaign.approvals.payer ? "approved" : "pending") : c.campaign.approvals.payee ? "approved" : "pending"}
                          </span>{" "}
                          · Other side{" "}
                          <span className={c.role === "payer" ? (c.campaign.approvals.payee ? "text-emerald-300" : "text-amber-300") : c.campaign.approvals.payer ? "text-emerald-300" : "text-amber-300"}>
                            {c.role === "payer" ? (c.campaign.approvals.payee ? "approved" : "pending") : c.campaign.approvals.payer ? "approved" : "pending"}
                          </span>
                        </p>
                      </>
                    ) : (
                      <p className="text-zinc-400">
                        {c.campaign?.draftStatus === "approved"
                          ? "Draft approved. Waiting for influencer to publish and share the live link."
                          : "Live link unlocks after draft approval."}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {c.role === "payee" &&
                        (!c.campaign?.draftUrl || c.campaign?.draftStatus === "changes_requested") && (
                        <button
                          onClick={() => setDraftFor(c)}
                          className="rounded-lg border border-emerald-400/40 px-4 py-2 text-emerald-300 transition hover:bg-emerald-400/10"
                        >
                          {c.campaign?.draftStatus === "changes_requested" ? "Resubmit draft" : "Submit draft"}
                        </button>
                      )}
                      {c.role === "payer" && c.campaign?.draftStatus === "pending_review" && (
                        <>
                          <textarea
                            value={draftReviewFeedback}
                            onChange={(e) => setDraftReviewFeedback(e.target.value)}
                            placeholder="Optional feedback"
                            className="min-w-[220px] rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/50"
                          />
                          <button
                            onClick={() => reviewCampaignDraft(c, true)}
                            className="rounded-lg bg-emerald-400 px-4 py-2 font-semibold text-zinc-950 transition hover:bg-emerald-300"
                          >
                            Approve draft
                          </button>
                          <button
                            onClick={() => reviewCampaignDraft(c, false)}
                            className="rounded-lg border border-white/15 px-4 py-2 text-zinc-300 transition hover:bg-white/5"
                          >
                            Request changes
                          </button>
                        </>
                      )}
                      {c.role === "payee" && c.campaign?.draftStatus === "approved" && !c.campaign?.deliverableUrl && (
                        <button
                          onClick={() => setShareFor(c)}
                          className="rounded-lg border border-emerald-400/40 px-4 py-2 text-emerald-300 transition hover:bg-emerald-400/10"
                        >
                          Mark content shared
                        </button>
                      )}
                      {c.campaign?.deliverableUrl &&
                        ((c.role === "payer" && !c.campaign.approvals.payer) ||
                          (c.role === "payee" && !c.campaign.approvals.payee)) && (
                          <>
                            <textarea
                              value={reviewFeedback}
                              onChange={(e) => setReviewFeedback(e.target.value)}
                              placeholder="Optional feedback if you request changes"
                              className="min-w-[220px] rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/50"
                            />
                            <button
                              onClick={() => verifyCampaign(c, true)}
                              className="rounded-lg bg-emerald-400 px-4 py-2 font-semibold text-zinc-950 transition hover:bg-emerald-300"
                            >
                              Verify content
                            </button>
                            <button
                              onClick={() => verifyCampaign(c, false)}
                              className="rounded-lg border border-white/15 px-4 py-2 text-zinc-300 transition hover:bg-white/5"
                            >
                              Request changes
                            </button>
                          </>
                        )}
                    </div>
                  </div>
                )}

                {c.status === "disputed" && c.dispute && (
                  <div className="mt-4 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm">
                    <p className="font-semibold text-red-300">
                      Dispute open — escrow frozen. “{c.dispute.reason}”
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {c.dispute.openedBy === myId ? (
                        <button
                          onClick={() => run(() => api.withdrawDispute(token!, c.id))}
                          className="rounded-lg border border-white/15 px-4 py-2 text-zinc-300 transition hover:bg-white/5"
                        >
                          Withdraw dispute
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => run(() => api.resolveDispute(token!, c.id, "refund"))}
                            className="rounded-lg border border-white/15 px-4 py-2 text-zinc-200 transition hover:bg-white/5"
                          >
                            Refund @{c.payer.handle}
                          </button>
                          <button
                            onClick={() => run(() => api.resolveDispute(token!, c.id, "release"))}
                            className="rounded-lg bg-emerald-400 px-4 py-2 font-semibold text-zinc-950 transition hover:bg-emerald-300"
                          >
                            Release to @{c.payee.handle}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </article>
            ))}
          </section>

          {checkout && (
            <CheckoutModal
              clientSecret={checkout.clientSecret}
              publishableKey={checkout.publishableKey}
              amountCents={checkout.collab.amountCents}
              title={checkout.collab.title}
              onSuccess={() => confirmFunding(checkout.collab.id)}
              onClose={() => setCheckout(null)}
            />
          )}

          {onboarding && payConfig?.publishableKey && (
            <PayoutOnboardingModal
              publishableKey={payConfig.publishableKey}
              onExit={() => {
                setOnboarding(false);
                refresh();
              }}
            />
          )}

          {disputeFor && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
              <div className="w-full max-w-md rounded-2xl border border-red-400/30 bg-zinc-900 p-6">
                <h3 className="text-lg font-bold text-white">Report a problem</h3>
                <p className="mt-1 text-sm text-zinc-400">
                  This freezes the {money(disputeFor.payment.heldCents)} in escrow until the dispute is resolved.
                </p>
                <textarea
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  rows={3}
                  placeholder="What went wrong? (e.g. they never showed up)"
                  className="mt-4 w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-3 text-white placeholder-zinc-500 outline-none focus:border-red-400/60"
                />
                <div className="mt-4 flex gap-3">
                  <button
                    onClick={openDispute}
                    className="flex-1 rounded-xl bg-red-400 py-2.5 font-bold text-zinc-950 transition hover:bg-red-300"
                  >
                    Open dispute
                  </button>
                  <button
                    onClick={() => setDisputeFor(null)}
                    className="rounded-xl border border-white/15 px-6 py-2.5 text-zinc-300 transition hover:bg-white/5"
                  >
                    Never mind
                  </button>
                </div>
              </div>
            </div>
          )}

          {draftFor && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
              <div className="w-full max-w-md rounded-2xl border border-emerald-400/30 bg-zinc-900 p-6">
                <h3 className="text-lg font-bold text-white">Submit draft for review</h3>
                <p className="mt-1 text-sm text-zinc-400">
                  Share a draft preview link before publishing on social.
                </p>
                <label className="mt-4 block cursor-pointer rounded-xl border border-dashed border-white/20 px-4 py-3 text-center text-sm text-zinc-300 transition hover:border-emerald-400/60 hover:bg-white/5">
                  {uploadingTarget === "draft"
                    ? `Uploading ${uploadProgress?.target === "draft" ? uploadProgress.percent : 0}%`
                    : "Select video/image file"}
                  <input
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadCampaignMedia(f, "draft");
                      e.target.value = "";
                    }}
                  />
                </label>
                {uploadingTarget === "draft" && (
                  <div className="mt-2">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all"
                        style={{ width: `${uploadProgress?.target === "draft" ? uploadProgress.percent : 0}%` }}
                      />
                    </div>
                    <p className="mt-1 text-right text-xs text-zinc-400">
                      {uploadProgress?.target === "draft" ? uploadProgress.percent : 0}%
                    </p>
                  </div>
                )}
                <input
                  value={draftUrl}
                  onChange={(e) => setDraftUrl(e.target.value)}
                  placeholder="https://drive.google.com/... or preview URL"
                  className="mt-4 w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-3 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                />
                <textarea
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                  rows={3}
                  placeholder="Optional notes for the brand"
                  className="mt-3 w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-3 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                />
                <div className="mt-4 flex gap-3">
                  <button
                    onClick={submitCampaignDraft}
                    className="flex-1 rounded-xl bg-emerald-400 py-2.5 font-bold text-zinc-950 transition hover:bg-emerald-300"
                  >
                    Submit draft
                  </button>
                  <button
                    onClick={() => setDraftFor(null)}
                    className="rounded-xl border border-white/15 px-6 py-2.5 text-zinc-300 transition hover:bg-white/5"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {shareFor && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
              <div className="w-full max-w-md rounded-2xl border border-emerald-400/30 bg-zinc-900 p-6">
                <h3 className="text-lg font-bold text-white">Mark content shared</h3>
                <p className="mt-1 text-sm text-zinc-400">
                  Share the public post URL so both sides can verify and release escrow.
                </p>
                <label className="mt-4 block cursor-pointer rounded-xl border border-dashed border-white/20 px-4 py-3 text-center text-sm text-zinc-300 transition hover:border-emerald-400/60 hover:bg-white/5">
                  {uploadingTarget === "deliverable"
                    ? `Uploading ${uploadProgress?.target === "deliverable" ? uploadProgress.percent : 0}%`
                    : "Select video/image file"}
                  <input
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadCampaignMedia(f, "deliverable");
                      e.target.value = "";
                    }}
                  />
                </label>
                {uploadingTarget === "deliverable" && (
                  <div className="mt-2">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all"
                        style={{ width: `${uploadProgress?.target === "deliverable" ? uploadProgress.percent : 0}%` }}
                      />
                    </div>
                    <p className="mt-1 text-right text-xs text-zinc-400">
                      {uploadProgress?.target === "deliverable" ? uploadProgress.percent : 0}%
                    </p>
                  </div>
                )}
                <input
                  value={deliverableUrl}
                  onChange={(e) => setDeliverableUrl(e.target.value)}
                  placeholder="https://instagram.com/p/..."
                  className="mt-4 w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-3 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                />
                <textarea
                  value={deliverableNotes}
                  onChange={(e) => setDeliverableNotes(e.target.value)}
                  rows={3}
                  placeholder="Optional notes (campaign hashtag, ad disclosure, etc.)"
                  className="mt-3 w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-3 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                />
                <div className="mt-4 flex gap-3">
                  <button
                    onClick={shareCampaignContent}
                    className="flex-1 rounded-xl bg-emerald-400 py-2.5 font-bold text-zinc-950 transition hover:bg-emerald-300"
                  >
                    Mark shared
                  </button>
                  <button
                    onClick={() => setShareFor(null)}
                    className="rounded-xl border border-white/15 px-6 py-2.5 text-zinc-300 transition hover:bg-white/5"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}

function ActionButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300"
    >
      {children}
    </button>
  );
}

function NewCollabForm({
  prefillEmail,
  onCreated,
  onError,
}: {
  prefillEmail: string;
  onCreated: () => void;
  onError: (m: string) => void;
}) {
  const [form, setForm] = useState({
    payeeEmail: prefillEmail,
    title: "",
    description: "",
    amount: "",
    deposit: "",
    scheduledAt: "",
    location: "",
    workflow: "in_person" as "in_person" | "brand_deal",
    campaignBrief: "",
    contentPlatform: "",
  });
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const token = session.token;
    if (!token) return;
    setBusy(true);
    try {
      const amountCents = Math.round(parseFloat(form.amount) * 100);
      const depositCents = form.deposit ? Math.round(parseFloat(form.deposit) * 100) : amountCents;
      await api.createCollab(token, {
        payeeEmail: form.payeeEmail,
        title: form.title,
        description: form.description || undefined,
        amountCents,
        depositCents,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        location: form.location || undefined,
        workflow: form.workflow,
        campaignBrief: form.workflow === "brand_deal" ? form.campaignBrief || undefined : undefined,
        contentPlatform: form.workflow === "brand_deal" ? form.contentPlatform || undefined : undefined,
      });
      onCreated();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not create collab.");
    } finally {
      setBusy(false);
    }
  }

  const input =
    "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-zinc-500 outline-none transition focus:border-emerald-400/60";

  return (
    <form onSubmit={submit} className="mt-8 grid gap-4 rounded-2xl border border-white/10 bg-white/5 p-6 sm:grid-cols-2">
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm text-zinc-300">Who are you requesting?</span>
        <input
          required
          type="email"
          className={input}
          placeholder="artist@example.com"
          value={form.payeeEmail}
          onChange={(e) => setForm({ ...form, payeeEmail: e.target.value })}
        />
      </label>
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm text-zinc-300">Request title</span>
        <input
          required
          className={input}
          placeholder={form.workflow === "brand_deal" ? "Instagram reel package for product launch" : "Live set at Warehouse 9"}
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
      </label>
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm text-zinc-300">Flow</span>
        <select
          className={input}
          value={form.workflow}
          onChange={(e) => setForm({ ...form, workflow: e.target.value as "in_person" | "brand_deal" })}
        >
          <option value="in_person">In-person meetup (QR check-in release)</option>
          <option value="brand_deal">Brand content deal (link + dual verification release)</option>
        </select>
      </label>
      <label>
        <span className="mb-1 block text-sm text-zinc-300">Suggested total amount (USD)</span>
        <input
          required
          type="number"
          min="1"
          step="0.01"
          className={input}
          placeholder="300"
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: e.target.value })}
        />
      </label>
      <label>
        <span className="mb-1 block text-sm text-zinc-300">Suggested deposit (USD, optional)</span>
        <input
          type="number"
          min="1"
          step="0.01"
          className={input}
          placeholder="Defaults to full amount"
          value={form.deposit}
          onChange={(e) => setForm({ ...form, deposit: e.target.value })}
        />
      </label>
      <label>
        <span className="mb-1 block text-sm text-zinc-300">Suggested schedule</span>
        <input
          required
          type="datetime-local"
          className={input}
          value={form.scheduledAt}
          onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
        />
      </label>
      <label>
        <span className="mb-1 block text-sm text-zinc-300">Suggested location</span>
        <input
          className={input}
          placeholder={form.workflow === "brand_deal" ? "Remote / online" : "Warehouse 9, Detroit"}
          value={form.location}
          onChange={(e) => setForm({ ...form, location: e.target.value })}
        />
      </label>
      {form.workflow === "brand_deal" && (
        <>
          <label>
            <span className="mb-1 block text-sm text-zinc-300">Content platform</span>
            <input
              className={input}
              placeholder="Instagram, TikTok, YouTube…"
              value={form.contentPlatform}
              onChange={(e) => setForm({ ...form, contentPlatform: e.target.value })}
            />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-sm text-zinc-300">Campaign brief</span>
            <textarea
              className={input}
              rows={3}
              placeholder="Talking points, CTA, posting deadline, ad disclosure, hashtags…"
              value={form.campaignBrief}
              onChange={(e) => setForm({ ...form, campaignBrief: e.target.value })}
            />
          </label>
        </>
      )}
      <label className="sm:col-span-2">
        <span className="mb-1 block text-sm text-zinc-300">Request notes (optional)</span>
        <textarea
          className={input}
          rows={3}
          placeholder="Set length, equipment, arrival time…"
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="rounded-xl bg-emerald-400 py-3 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50 sm:col-span-2"
      >
        {busy ? "Sending…" : "Send request"}
      </button>
    </form>
  );
}
