import React, { useCallback, useEffect, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { useStripe } from "@stripe/stripe-react-native";
import * as WebBrowser from "expo-web-browser";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { api, money, type Collab, type PayoutStatus } from "../api";
import { Button, Card, ErrorBanner, StatusChip } from "../components";
import { colors } from "../theme";

type CampaignUpload = { base64DataUrl: string; mediaType: "image" | "video"; previewUri: string };

function toLocalScheduleInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function pickCampaignMedia(): Promise<CampaignUpload | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return null;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsEditing: false,
    quality: 0.8,
    base64: true,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  if (asset.type === "video") {
    const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
    const uri = asset.uri.toLowerCase();
    const mime = uri.endsWith(".mov") ? "video/quicktime" : uri.endsWith(".webm") ? "video/webm" : "video/mp4";
    return { base64DataUrl: `data:${mime};base64,${base64}`, mediaType: "video", previewUri: asset.uri };
  }
  return {
    base64DataUrl: `data:image/jpeg;base64,${asset.base64}`,
    mediaType: "image",
    previewUri: asset.uri,
  };
}

export function CollabDetailScreen({
  token,
  collabId,
  onBack,
  onScan,
}: {
  token: string;
  collabId: string;
  onBack: () => void;
  onScan: (collab: Collab) => void;
}) {
  const [collab, setCollab] = useState<Collab | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [payoutStatus, setPayoutStatus] = useState<PayoutStatus | null>(null);
  const [disputeReason, setDisputeReason] = useState("");
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [draftUrl, setDraftUrl] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [draftFeedback, setDraftFeedback] = useState("");
  const [deliveryUrl, setDeliveryUrl] = useState("");
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [uploadingTarget, setUploadingTarget] = useState<"draft" | "deliverable" | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ target: "draft" | "deliverable"; percent: number } | null>(null);
  const [termsTitle, setTermsTitle] = useState("");
  const [termsDescription, setTermsDescription] = useState("");
  const [termsAmount, setTermsAmount] = useState("");
  const [termsDeposit, setTermsDeposit] = useState("");
  const [termsSchedule, setTermsSchedule] = useState("");
  const [termsLocation, setTermsLocation] = useState("");
  const [termsCampaignBrief, setTermsCampaignBrief] = useState("");
  const [termsPlatform, setTermsPlatform] = useState("");
  const [termsSeedKey, setTermsSeedKey] = useState("");
  const { initPaymentSheet, presentPaymentSheet } = useStripe();

  const refresh = useCallback(async () => {
    try {
      const { collab } = await api.collab(token, collabId);
      setCollab(collab);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load collab.");
    }
  }, [token, collabId]);

  useEffect(() => {
    refresh();
    api.payoutStatus(token).then(setPayoutStatus).catch(() => null);
    // Poll while waiting for the other party's check-in so the payout shows up live.
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, [refresh, token]);

  useEffect(() => {
    if (!collab || !["proposed", "terms_proposed"].includes(collab.status)) return;
    const seedKey = `${collab.id}:${collab.status}`;
    if (termsSeedKey === seedKey) return;
    setTermsTitle(collab.title);
    setTermsDescription(collab.description ?? "");
    setTermsAmount((collab.amountCents / 100).toFixed(2));
    setTermsDeposit((collab.depositCents / 100).toFixed(2));
    setTermsSchedule(toLocalScheduleInput(collab.scheduledAt));
    setTermsLocation(collab.location ?? "");
    setTermsCampaignBrief(collab.campaign?.brief ?? "");
    setTermsPlatform(collab.campaign?.platform ?? "");
    setTermsSeedKey(seedKey);
  }, [collab, termsSeedKey]);

  async function act(action: "accept" | "cancel") {
    setError(null);
    setBusy(true);
    try {
      const { collab } = await api.action(token, collabId, action);
      setCollab(collab);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function lockEscrow() {
    try {
      const result = await api.fund(token, collabId);
      if (result.funded) {
        setCollab(result.collab);
        return;
      }
      if (!result.clientSecret) throw new Error("Payment could not be started.");
      // Real card entry, fully in-app via Stripe PaymentSheet.
      const init = await initPaymentSheet({
        paymentIntentClientSecret: result.clientSecret,
        merchantDisplayName: "One Collab",
        style: "alwaysDark",
      });
      if (init.error) throw new Error(init.error.message);
      const sheet = await presentPaymentSheet();
      if (sheet.error) {
        if (sheet.error.code !== "Canceled") throw new Error(sheet.error.message);
        return;
      }
      const confirmed = await api.fundConfirm(token, collabId);
      setCollab(confirmed.collab);
    } catch (err) {
      throw err;
    }
  }

  async function fund() {
    setError(null);
    setBusy(true);
    try {
      await lockEscrow();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTerms() {
    setError(null);
    const amount = parseFloat(termsAmount);
    if (!termsTitle.trim() || !amount || !termsSchedule.trim()) {
      setError("Title, amount, and schedule are required.");
      return;
    }
    const scheduled = new Date(termsSchedule);
    if (Number.isNaN(scheduled.getTime())) {
      setError("Enter schedule as YYYY-MM-DD HH:MM (e.g. 2026-12-15 21:00).");
      return;
    }
    setBusy(true);
    try {
      const amountCents = Math.round(amount * 100);
      const depositCents = termsDeposit.trim() ? Math.round(parseFloat(termsDeposit) * 100) : amountCents;
      const { collab } = await api.proposeCollabTerms(token, collabId, {
        title: termsTitle.trim(),
        description: termsDescription.trim() || undefined,
        amountCents,
        depositCents,
        scheduledAt: scheduled.toISOString(),
        location: termsLocation.trim() || undefined,
        campaignBrief: termsCampaignBrief.trim() || undefined,
        contentPlatform: termsPlatform.trim() || undefined,
      });
      setCollab(collab);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send terms.");
    } finally {
      setBusy(false);
    }
  }

  async function acceptTermsAndFund() {
    setError(null);
    setBusy(true);
    try {
      const accepted = await api.acceptCollabTerms(token, collabId);
      setCollab(accepted.collab);
      await lockEscrow();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept terms.");
    } finally {
      setBusy(false);
    }
  }

  async function setUpPayouts() {
    setError(null);
    try {
      const { url } = await api.connectPayouts(token);
      await WebBrowser.openBrowserAsync(url);
      const status = await api.payoutStatus(token);
      setPayoutStatus(status);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start payout setup.");
    }
  }

  async function openDispute() {
    if (!disputeReason.trim()) {
      setError("Describe what went wrong.");
      return;
    }
    setBusy(true);
    try {
      const { collab } = await api.openDispute(token, collabId, disputeReason.trim());
      setCollab(collab);
      setShowDisputeForm(false);
      setDisputeReason("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the dispute.");
    } finally {
      setBusy(false);
    }
  }

  async function withdrawDispute() {
    setBusy(true);
    try {
      const { collab } = await api.withdrawDispute(token, collabId);
      setCollab(collab);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not withdraw the dispute.");
    } finally {
      setBusy(false);
    }
  }

  async function resolveDispute(outcome: "refund" | "release") {
    setBusy(true);
    try {
      const { collab } = await api.resolveDispute(token, collabId, outcome);
      setCollab(collab);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resolve the dispute.");
    } finally {
      setBusy(false);
    }
  }

  async function shareCampaignContent() {
    if (!deliveryUrl.trim()) {
      setError("Enter the link where the branded content is posted.");
      return;
    }
    setBusy(true);
    try {
      const { collab } = await api.shareCampaignContent(token, collabId, {
        deliverableUrl: deliveryUrl.trim(),
        deliverableNotes: deliveryNotes.trim() || undefined,
      });
      setCollab(collab);
      setDeliveryUrl("");
      setDeliveryNotes("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark content as shared.");
    } finally {
      setBusy(false);
    }
  }

  async function submitCampaignDraft() {
    if (!draftUrl.trim()) {
      setError("Enter a draft preview link.");
      return;
    }
    setBusy(true);
    try {
      const { collab } = await api.submitCampaignDraft(token, collabId, {
        draftUrl: draftUrl.trim(),
        draftNotes: draftNotes.trim() || undefined,
      });
      setCollab(collab);
      setDraftUrl("");
      setDraftNotes("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit draft.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewCampaignDraft(approved: boolean) {
    setBusy(true);
    try {
      const { collab } = await api.reviewCampaignDraft(token, collabId, {
        approved,
        feedback: draftFeedback.trim() || undefined,
      });
      setCollab(collab);
      setDraftFeedback("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not review draft.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadCampaignFile(target: "draft" | "deliverable") {
    const picked = await pickCampaignMedia();
    if (!picked) return;
    setUploadingTarget(target);
    setUploadProgress({ target, percent: 0 });
    try {
      const { url } = await api.uploadMedia(token, picked.base64DataUrl, (percent) =>
        setUploadProgress({ target, percent })
      );
      if (target === "draft") setDraftUrl(url);
      else setDeliveryUrl(url);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload file.");
    } finally {
      setUploadingTarget(null);
      setUploadProgress(null);
    }
  }

  async function verifyCampaignContent(approved: boolean) {
    setBusy(true);
    try {
      const { collab } = await api.verifyCampaignContent(token, collabId, {
        approved,
        feedback: reviewFeedback.trim() || undefined,
      });
      setCollab(collab);
      setReviewFeedback("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit verification.");
    } finally {
      setBusy(false);
    }
  }

  if (!collab) {
    return (
      <View style={[styles.container, { justifyContent: "center" }]}>
        <ErrorBanner message={error} />
        <Text style={{ color: colors.muted, textAlign: "center" }}>Loading…</Text>
        <Text style={styles.back} onPress={onBack}>
          ‹ Back
        </Text>
      </View>
    );
  }

  const other = collab.role === "payer" ? collab.payee : collab.payer;
  const iCheckedIn = Boolean(collab.checkins[collab.role]);
  const theyCheckedIn = Boolean(collab.checkins[collab.role === "payer" ? "payee" : "payer"]);
  const myApproved = collab.role === "payer" ? collab.campaign?.approvals?.payer : collab.campaign?.approvals?.payee;
  const otherApproved = collab.role === "payer" ? collab.campaign?.approvals?.payee : collab.campaign?.approvals?.payer;
  const qrPayload = JSON.stringify({ collabId: collab.id, token: collab.myCheckinToken });

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={styles.container}>
      <Text style={styles.back} onPress={onBack}>
        ‹ Back
      </Text>

      <View style={styles.titleRow}>
        <Text style={styles.title}>{collab.title}</Text>
        <StatusChip status={collab.status} />
      </View>
      <Text style={styles.sub}>
        {collab.role === "payer" ? `You requested @${other.handle}` : `@${other.handle} requested you`}
      </Text>

      <Card style={{ marginTop: 16 }}>
        <Row label="Total" value={money(collab.amountCents)} accent />
        <Row label="In escrow" value={money(collab.payment.heldCents)} />
        <Row label="When" value={new Date(collab.scheduledAt).toLocaleString()} />
        {!!collab.location && <Row label="Where" value={collab.location} />}
        <Row label="Flow" value={collab.workflow === "brand_deal" ? "Brand content deal" : "In-person meetup"} />
        {collab.workflow === "brand_deal" && !!collab.campaign?.platform && <Row label="Platform" value={collab.campaign.platform} />}
        {collab.workflow === "brand_deal" && !!collab.campaign?.brief && <Row label="Campaign brief" value={collab.campaign.brief} />}
        {!!collab.description && <Row label="Details" value={collab.description} />}
      </Card>

      <ErrorBanner message={error} />

      {/* Lifecycle actions */}
      <View style={{ gap: 10, marginTop: 16 }}>
        {collab.status === "proposed" && collab.role === "payee" && (
          <>
            {payoutStatus && !payoutStatus.payoutsEnabled && (
              <Card style={{ borderColor: colors.warning }}>
                <Text style={styles.checkinTitle}>Set up payouts first</Text>
                <Text style={styles.hint}>
                  Connect your bank details (~2 minutes) so the payment has somewhere to land when you scan in.
                </Text>
                <View style={{ marginTop: 12 }}>
                  <Button title="Set up payouts" onPress={setUpPayouts} variant="secondary" />
                </View>
              </Card>
            )}
            <Card>
              <Text style={styles.checkinTitle}>Set your final terms</Text>
              <Text style={styles.hint}>
                Finalize boundaries, price, and schedule. Once sent, @{other.handle} can accept and lock escrow.
              </Text>
              <TextInput
                style={styles.disputeInput}
                placeholder="Title"
                placeholderTextColor={colors.muted}
                value={termsTitle}
                onChangeText={setTermsTitle}
              />
              <TextInput
                style={styles.disputeInput}
                placeholder="Final amount in USD (e.g. 300)"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                value={termsAmount}
                onChangeText={setTermsAmount}
              />
              <TextInput
                style={styles.disputeInput}
                placeholder="Deposit in USD (defaults to full amount)"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                value={termsDeposit}
                onChangeText={setTermsDeposit}
              />
              <TextInput
                style={styles.disputeInput}
                placeholder="YYYY-MM-DD HH:MM"
                placeholderTextColor={colors.muted}
                value={termsSchedule}
                onChangeText={setTermsSchedule}
              />
              <TextInput
                style={styles.disputeInput}
                placeholder="Location"
                placeholderTextColor={colors.muted}
                value={termsLocation}
                onChangeText={setTermsLocation}
              />
              {collab.workflow === "brand_deal" && (
                <>
                  <TextInput
                    style={styles.disputeInput}
                    placeholder="Campaign brief"
                    placeholderTextColor={colors.muted}
                    value={termsCampaignBrief}
                    onChangeText={setTermsCampaignBrief}
                    multiline
                  />
                  <TextInput
                    style={styles.disputeInput}
                    placeholder="Content platform"
                    placeholderTextColor={colors.muted}
                    value={termsPlatform}
                    onChangeText={setTermsPlatform}
                  />
                </>
              )}
              <TextInput
                style={styles.disputeInput}
                placeholder="Extra details (optional)"
                placeholderTextColor={colors.muted}
                value={termsDescription}
                onChangeText={setTermsDescription}
                multiline
              />
              <Button title="Send final terms" onPress={sendTerms} busy={busy} />
            </Card>
          </>
        )}
        {collab.status === "proposed" && collab.role === "payer" && (
          <Text style={styles.hint}>Waiting for @{other.handle} to send final terms…</Text>
        )}
        {collab.status === "terms_proposed" && collab.role === "payer" && (
          <Button title={`Accept terms & lock ${money(collab.amountCents)}`} onPress={acceptTermsAndFund} busy={busy} />
        )}
        {collab.status === "terms_proposed" && collab.role === "payee" && (
          <Text style={styles.hint}>Waiting for @{other.handle} to accept your terms and lock escrow…</Text>
        )}
        {collab.status === "accepted" && collab.role === "payer" && (
          <Button title={`Lock ${money(collab.amountCents)} escrow`} onPress={fund} busy={busy} />
        )}
        {collab.status === "accepted" && collab.role === "payee" && (
          <Text style={styles.hint}>Waiting for @{other.handle} to lock the deposit…</Text>
        )}

        {collab.status === "funded" && collab.workflow === "in_person" && (
          <Card style={{ borderColor: colors.accent }}>
            <Text style={styles.checkinTitle}>Meetup check-in</Text>
            <Text style={styles.hint}>
              {iCheckedIn && theyCheckedIn
                ? "Both checked in!"
                : iCheckedIn
                ? `You're checked in. Waiting on @${other.handle} to scan your QR.`
                : `Scan @${other.handle}'s QR code — and have them scan yours. When both land, the payment releases instantly.`}
            </Text>
            <View style={{ gap: 10, marginTop: 14 }}>
              {!theyCheckedIn && <Button title="Show my QR code" onPress={() => setShowQr(true)} variant="secondary" />}
              {!iCheckedIn && <Button title={`Scan @${other.handle}'s QR`} onPress={() => onScan(collab)} />}
            </View>
          </Card>
        )}

        {collab.status === "funded" && collab.workflow === "brand_deal" && (
          <Card style={{ borderColor: colors.accent }}>
            <Text style={styles.checkinTitle}>Branded content verification</Text>
            <Text style={styles.hint}>
              Step 1: influencer submits a draft. Step 2: brand approves. Step 3: influencer posts and shares live link.
            </Text>
            <Text style={[styles.hint, { marginTop: 8 }]}>
              Draft status:{" "}
              {collab.campaign?.draftStatus === "approved"
                ? "Approved"
                : collab.campaign?.draftStatus === "changes_requested"
                ? "Changes requested"
                : collab.campaign?.draftStatus === "pending_review"
                ? "Pending brand review"
                : "Waiting on influencer draft"}
            </Text>
            {!!collab.campaign?.draftUrl && <Text style={[styles.hint, { marginTop: 6 }]}>Draft URL: {collab.campaign.draftUrl}</Text>}
            {!!collab.campaign?.draftFeedback && (
              <Text style={[styles.hint, { marginTop: 4 }]}>Draft feedback: {collab.campaign.draftFeedback}</Text>
            )}
            {collab.role === "payee" &&
              (!collab.campaign?.draftUrl || collab.campaign?.draftStatus === "changes_requested") && (
                <View style={{ marginTop: 12 }}>
                  <Button
                    title={
                      uploadingTarget === "draft"
                        ? `Uploading ${uploadProgress?.target === "draft" ? uploadProgress.percent : 0}%`
                        : "Select video/image file"
                    }
                    onPress={() => uploadCampaignFile("draft")}
                    variant="secondary"
                    busy={uploadingTarget === "draft"}
                  />
                  {uploadingTarget === "draft" && (
                    <View style={styles.uploadProgressWrap}>
                      <View style={styles.uploadProgressTrack}>
                        <View
                          style={[
                            styles.uploadProgressFill,
                            { width: `${uploadProgress?.target === "draft" ? uploadProgress.percent : 0}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.uploadProgressText}>
                        {uploadProgress?.target === "draft" ? uploadProgress.percent : 0}%
                      </Text>
                    </View>
                  )}
                  <TextInput
                    style={styles.disputeInput}
                    placeholder="https://drive.google.com/... or preview URL"
                    placeholderTextColor={colors.muted}
                    value={draftUrl}
                    onChangeText={setDraftUrl}
                    autoCapitalize="none"
                  />
                  <TextInput
                    style={styles.disputeInput}
                    placeholder="Notes for brand review (optional)"
                    placeholderTextColor={colors.muted}
                    value={draftNotes}
                    onChangeText={setDraftNotes}
                    multiline
                  />
                  <Button
                    title={collab.campaign?.draftStatus === "changes_requested" ? "Resubmit draft" : "Submit draft"}
                    onPress={submitCampaignDraft}
                    busy={busy}
                  />
                </View>
              )}
            {collab.role === "payer" && collab.campaign?.draftStatus === "pending_review" && (
              <View style={{ gap: 10, marginTop: 12 }}>
                <TextInput
                  style={styles.disputeInput}
                  placeholder="Optional feedback for influencer"
                  placeholderTextColor={colors.muted}
                  value={draftFeedback}
                  onChangeText={setDraftFeedback}
                  multiline
                />
                <Button title="Approve draft" onPress={() => reviewCampaignDraft(true)} busy={busy} />
                <Button title="Request changes" onPress={() => reviewCampaignDraft(false)} variant="secondary" busy={busy} />
              </View>
            )}
            {!!collab.campaign?.deliverableUrl && (
              <>
                <Text style={[styles.hint, { marginTop: 10 }]}>Shared URL: {collab.campaign.deliverableUrl}</Text>
                {!!collab.campaign.deliverableNotes && (
                  <Text style={[styles.hint, { marginTop: 4 }]}>Notes: {collab.campaign.deliverableNotes}</Text>
                )}
                <Text style={[styles.hint, { marginTop: 8 }]}>
                  Verification: You {myApproved ? "✅" : "⏳"} · @{other.handle} {otherApproved ? "✅" : "⏳"}
                </Text>
              </>
            )}
            {collab.role === "payee" &&
              collab.campaign?.draftStatus === "approved" &&
              !collab.campaign?.deliverableUrl && (
              <View style={{ marginTop: 12 }}>
                <Button
                  title={
                    uploadingTarget === "deliverable"
                      ? `Uploading ${uploadProgress?.target === "deliverable" ? uploadProgress.percent : 0}%`
                      : "Select video/image file"
                  }
                  onPress={() => uploadCampaignFile("deliverable")}
                  variant="secondary"
                  busy={uploadingTarget === "deliverable"}
                />
                {uploadingTarget === "deliverable" && (
                  <View style={styles.uploadProgressWrap}>
                    <View style={styles.uploadProgressTrack}>
                      <View
                        style={[
                          styles.uploadProgressFill,
                          { width: `${uploadProgress?.target === "deliverable" ? uploadProgress.percent : 0}%` },
                        ]}
                      />
                    </View>
                    <Text style={styles.uploadProgressText}>
                      {uploadProgress?.target === "deliverable" ? uploadProgress.percent : 0}%
                    </Text>
                  </View>
                )}
                <TextInput
                  style={styles.disputeInput}
                  placeholder="https://instagram.com/p/..."
                  placeholderTextColor={colors.muted}
                  value={deliveryUrl}
                  onChangeText={setDeliveryUrl}
                  autoCapitalize="none"
                />
                <TextInput
                  style={styles.disputeInput}
                  placeholder="Notes (optional)"
                  placeholderTextColor={colors.muted}
                  value={deliveryNotes}
                  onChangeText={setDeliveryNotes}
                  multiline
                />
                <Button title="Mark content shared" onPress={shareCampaignContent} busy={busy} />
              </View>
            )}
            {!!collab.campaign?.deliverableUrl && !myApproved && (
              <View style={{ gap: 10, marginTop: 12 }}>
                <TextInput
                  style={styles.disputeInput}
                  placeholder="Optional feedback if requesting changes"
                  placeholderTextColor={colors.muted}
                  value={reviewFeedback}
                  onChangeText={setReviewFeedback}
                  multiline
                />
                <Button title="Verify and release when both approve" onPress={() => verifyCampaignContent(true)} busy={busy} />
                <Button title="Request changes" onPress={() => verifyCampaignContent(false)} variant="secondary" busy={busy} />
              </View>
            )}
          </Card>
        )}

        {collab.status === "completed" && (
          <Card style={{ borderColor: colors.accent }}>
            <Text style={styles.checkinTitle}>Collab completed 🎉</Text>
            <Text style={styles.hint}>
              {collab.workflow === "brand_deal" ? "Both parties verified the shared content." : "Both parties were present."}{" "}
              {money(collab.amountCents - (collab.payment.feeCents ?? 0))} was released to{" "}
              @{collab.payee.handle}
              {collab.payment.releasedAt ? ` on ${new Date(collab.payment.releasedAt).toLocaleString()}` : ""}.
            </Text>
          </Card>
        )}

        {/* Dispute / no-show flow */}
        {collab.status === "disputed" && collab.dispute && (
          <Card style={{ borderColor: colors.danger }}>
            <Text style={[styles.checkinTitle, { color: colors.danger }]}>Dispute open ⚠️</Text>
            <Text style={styles.hint}>
              {collab.dispute.openedBy === (collab.role === "payer" ? collab.payer.id : collab.payee.id)
                ? "You reported:"
                : `@${other.handle} reported:`}{" "}
              “{collab.dispute.reason}”
            </Text>
            <Text style={[styles.hint, { marginTop: 8 }]}>
              Escrow is frozen. {money(collab.payment.heldCents)} stays locked until this is resolved.
            </Text>
            <View style={{ gap: 10, marginTop: 14 }}>
              {collab.dispute.openedBy === (collab.role === "payer" ? collab.payer.id : collab.payee.id) ? (
                <Button title="Withdraw dispute" onPress={withdrawDispute} variant="secondary" busy={busy} />
              ) : (
                <>
                  <Text style={styles.hint}>Resolve it by choosing where the money goes:</Text>
                  <Button
                    title={`Refund @${collab.payer.handle} (money back)`}
                    onPress={() => resolveDispute("refund")}
                    variant="secondary"
                    busy={busy}
                  />
                  <Button
                    title={`Release payment to @${collab.payee.handle}`}
                    onPress={() => resolveDispute("release")}
                    busy={busy}
                  />
                </>
              )}
            </View>
          </Card>
        )}

        {collab.status === "cancelled" && collab.dispute?.resolution === "refund" && (
          <Card>
            <Text style={styles.checkinTitle}>Dispute resolved</Text>
            <Text style={styles.hint}>The deposit was refunded to @{collab.payer.handle}.</Text>
          </Card>
        )}

        {collab.status === "funded" && !showDisputeForm && (
          <Button title="Report a problem / no-show" onPress={() => setShowDisputeForm(true)} variant="danger" />
        )}
        {collab.status === "funded" && showDisputeForm && (
          <Card style={{ borderColor: colors.danger }}>
            <Text style={styles.checkinTitle}>Report a problem</Text>
            <Text style={styles.hint}>
              This freezes the {money(collab.payment.heldCents)} in escrow until the dispute is resolved.
            </Text>
            <TextInput
              style={styles.disputeInput}
              placeholder="What went wrong? (e.g. they never showed up)"
              placeholderTextColor={colors.muted}
              value={disputeReason}
              onChangeText={setDisputeReason}
              multiline
            />
            <View style={{ gap: 10 }}>
              <Button title="Open dispute" onPress={openDispute} variant="danger" busy={busy} />
              <Button title="Never mind" onPress={() => setShowDisputeForm(false)} variant="secondary" />
            </View>
          </Card>
        )}

        {["proposed", "terms_proposed", "accepted", "funded"].includes(collab.status) && (
          <Button title="Cancel collab" onPress={() => act("cancel")} variant="danger" busy={busy} />
        )}
      </View>

      {/* Timeline */}
      <Text style={styles.sectionTitle}>Activity</Text>
      <Card>
        {collab.history.map((h, i) => (
          <View key={i} style={[styles.historyRow, i > 0 && { borderTopColor: colors.border, borderTopWidth: 1 }]}>
            <Text style={{ color: colors.text, fontSize: 14 }}>{h.note}</Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
              {new Date(h.at).toLocaleString()}
            </Text>
          </View>
        ))}
      </Card>

      {/* QR modal */}
      <Modal visible={showQr && collab.workflow === "in_person"} transparent animationType="fade" onRequestClose={() => setShowQr(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.checkinTitle}>Your check-in code</Text>
            <Text style={[styles.hint, { textAlign: "center" }]}>
              Have @{other.handle} scan this inside their One Collab app.
            </Text>
            <View style={styles.qrBox}>
              <QRCode value={qrPayload} size={220} backgroundColor="#ffffff" color="#09090b" />
            </View>
            <Button title="Done" onPress={() => setShowQr(false)} variant="secondary" />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function Row({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={{ color: colors.muted, fontSize: 14 }}>{label}</Text>
      <Text
        style={{
          color: accent ? colors.accent : colors.text,
          flexShrink: 1,
          fontSize: 14,
          fontWeight: accent ? "800" : "500",
          textAlign: "right",
        }}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 60, paddingTop: 64 },
  back: { color: colors.accent, fontSize: 16, marginBottom: 12 },
  titleRow: { alignItems: "center", flexDirection: "row", gap: 10, justifyContent: "space-between" },
  title: { color: colors.text, flex: 1, fontSize: 24, fontWeight: "800" },
  sub: { color: colors.muted, fontSize: 14, marginTop: 4 },
  row: { flexDirection: "row", gap: 16, justifyContent: "space-between", paddingVertical: 6 },
  hint: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  checkinTitle: { color: colors.text, fontSize: 17, fontWeight: "700", marginBottom: 6 },
  disputeInput: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: 14,
    marginVertical: 12,
    minHeight: 70,
    paddingHorizontal: 12,
    paddingVertical: 10,
    textAlignVertical: "top",
  },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "700", marginBottom: 10, marginTop: 24 },
  uploadProgressWrap: { marginTop: 10 },
  uploadProgressTrack: {
    backgroundColor: colors.border,
    borderRadius: 999,
    height: 8,
    overflow: "hidden",
    width: "100%",
  },
  uploadProgressFill: { backgroundColor: colors.accent, height: "100%" },
  uploadProgressText: { color: colors.muted, fontSize: 12, marginTop: 6, textAlign: "right" },
  historyRow: { paddingVertical: 10 },
  modalBackdrop: {
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.8)",
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    width: "100%",
  },
  qrBox: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    marginVertical: 20,
    padding: 16,
  },
});
