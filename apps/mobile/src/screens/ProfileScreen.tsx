import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Dimensions,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import { useStripe } from "@stripe/stripe-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  absUrl,
  api,
  money,
  session,
  type Profile,
  type PublicUser,
  type User,
  type PayoutStatus,
  type PaymentMethodSummary,
} from "../api";
import { Avatar, Button, Card, ErrorBanner, Input } from "../components";
import { colors } from "../theme";

const GRID_W = Dimensions.get("window").width - 32;

function PostGrid({ posts, onDelete }: { posts: Profile["posts"]; onDelete?: (id: string) => void }) {
  if (posts.length === 0) {
    return <Text style={{ color: colors.muted, marginTop: 16, textAlign: "center" }}>No posts yet.</Text>;
  }
  return (
    <View style={styles.grid}>
      {posts.map((p) => (
        <Pressable
          key={p.id}
          onLongPress={
            onDelete
              ? () =>
                  Alert.alert("Delete post?", p.caption || "This post will be removed.", [
                    { text: "Cancel", style: "cancel" },
                    { text: "Delete", style: "destructive", onPress: () => onDelete(p.id) },
                  ])
              : undefined
          }
        >
          <Image source={{ uri: absUrl(p.imageUrl) ?? undefined }} style={styles.gridImage} />
        </Pressable>
      ))}
    </View>
  );
}

function Stats({ profile }: { profile: Profile }) {
  return (
    <View style={styles.stats}>
      <View style={styles.stat}>
        <Text style={styles.statNum}>{profile.postCount}</Text>
        <Text style={styles.statLabel}>Posts</Text>
      </View>
      <View style={styles.stat}>
        <Text style={styles.statNum}>{profile.followers}</Text>
        <Text style={styles.statLabel}>Followers</Text>
      </View>
      <View style={styles.stat}>
        <Text style={styles.statNum}>{profile.following}</Text>
        <Text style={styles.statLabel}>Following</Text>
      </View>
    </View>
  );
}

async function pickImage(): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return null;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
    base64: true,
  });
  if (result.canceled || !result.assets[0]?.base64) return null;
  return `data:image/jpeg;base64,${result.assets[0].base64}`;
}

export function ProfileScreen({
  token,
  me,
  onSignedOut,
  onBack,
  onOpenWallet,
}: {
  token: string;
  me: User;
  onSignedOut: () => void;
  onBack?: () => void;
  onOpenWallet: () => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [wallet, setWallet] = useState(me.balanceCents);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bio, setBio] = useState(me.bio ?? "");
  const [displayName, setDisplayName] = useState(me.name ?? "");
  const [publicUsername, setPublicUsername] = useState((me.handle ?? "").replace(/^@+/, ""));
  const [accountType, setAccountType] = useState<"influencer" | "brand" | "both">((me.accountType as "influencer" | "brand" | "both") ?? "influencer");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [newPost, setNewPost] = useState<{ imageBase64: string; caption: string } | null>(null);
  const [payoutStatus, setPayoutStatus] = useState<PayoutStatus | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodSummary[]>([]);
  const insets = useSafeAreaInsets();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();

  const refresh = useCallback(async () => {
    try {
      const [p, meRes] = await Promise.all([api.profile(token, me.id), api.me(token)]);
      setProfile(p);
      setWallet(meRes.user.balanceCents);
      setBio(p.user.bio);
      setDisplayName(p.user.name ?? "");
      setPublicUsername((p.user.handle ?? "").replace(/^@+/, ""));
      setAccountType((p.user.accountType as "influencer" | "brand" | "both") ?? "influencer");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your profile.");
    }
  }, [token, me.id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function saveProfile() {
    setBusy(true);
    try {
      await api.updateMe(token, { bio });
      setEditing(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setBusy(false);
    }
  }

  async function changeAvatar() {
    const img = await pickImage();
    if (!img) return;
    setBusy(true);
    try {
      await api.updateMe(token, { avatarBase64: img });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update your photo.");
    } finally {
      setBusy(false);
    }
  }

  async function startPost() {
    const img = await pickImage();
    if (img) setNewPost({ imageBase64: img, caption: "" });
  }

  async function sharePost() {
    if (!newPost) return;
    setBusy(true);
    try {
      await api.createPost(token, { imageBase64: newPost.imageBase64, caption: newPost.caption });
      setNewPost(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share the post.");
    } finally {
      setBusy(false);
    }
  }

  async function deletePost(id: string) {
    try {
      await api.deletePost(token, id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the post.");
    }
  }

  async function logout() {
    await session.clear();
    onSignedOut();
  }

  async function savePublicUsername() {
    setBusy(true);
    try {
      await api.updateMe(token, {
        name: displayName.trim() || me.name,
        handle: publicUsername.trim().replace(/^@+/, ""),
        bio: bio.trim().slice(0, 300),
        accountType,
      });
      setSettingsOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your profile settings.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    setBusy(true);
    try {
      await api.changePassword(token, { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setError(null);
      Alert.alert("Password updated", "Your password was reset successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset your password.");
    } finally {
      setBusy(false);
    }
  }

  async function setUpPayouts() {
    setBusy(true);
    try {
      const { url } = await api.connectPayouts(token);
      await WebBrowser.openBrowserAsync(url);
      await refreshPaymentSettings();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open payout setup.");
    } finally {
      setBusy(false);
    }
  }

  async function refreshPaymentSettings() {
    try {
      const [status, methods] = await Promise.all([
        api.payoutStatus(token),
        api.paymentMethods(token),
      ]);
      setPayoutStatus(status);
      setPaymentMethods(methods.methods);
    } catch {
      setPayoutStatus(null);
      setPaymentMethods([]);
    }
  }

  async function addPurchaseCard(kind: "debit" | "credit") {
    setPaymentBusy(true);
    try {
      const session = await api.paymentMethodSetupSession(token);
      const init = await initPaymentSheet({
        merchantDisplayName: "One Collab",
        style: "alwaysDark",
        customerId: session.customerId,
        customerEphemeralKeySecret: session.customerEphemeralKeySecret,
        setupIntentClientSecret: session.setupIntentClientSecret,
      });
      if (init.error) throw new Error(init.error.message);
      const presented = await presentPaymentSheet();
      if (presented.error) {
        if (presented.error.code !== "Canceled") throw new Error(presented.error.message);
        return;
      }
      Alert.alert(
        kind === "debit" ? "Debit card added" : "Credit card added",
        kind === "debit"
          ? "Your debit card is ready for purchases and escrow funding. Withdrawals/cash-outs still use your payout account."
          : "Your credit card is ready for purchases and escrow funding. Withdrawals/cash-outs cannot be sent to a credit card."
      );
      await refreshPaymentSettings();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add payment card.");
    } finally {
      setPaymentBusy(false);
    }
  }

  function openSettings() {
    setDisplayName(profile?.user.name ?? me.name ?? "");
    setPublicUsername((profile?.user.handle ?? me.handle ?? "").replace(/^@+/, ""));
    setBio(profile?.user.bio ?? me.bio ?? "");
    setAccountType((profile?.user.accountType as "influencer" | "brand" | "both") ?? (me.accountType as "influencer" | "brand" | "both") ?? "influencer");
    setCurrentPassword("");
    setNewPassword("");
    refreshPaymentSettings();
    setSettingsOpen(true);
  }

  function paymentMethodsLabel() {
    if (paymentMethods.length === 0) return "No saved cards yet.";
    const preview = paymentMethods
      .slice(0, 2)
      .map((m) => `${m.brand.toUpperCase()} •••• ${m.last4} (${m.funding})`)
      .join(" · ");
    const extra = paymentMethods.length > 2 ? ` +${paymentMethods.length - 2} more` : "";
    return `${paymentMethods.length} saved card${paymentMethods.length === 1 ? "" : "s"}: ${preview}${extra}`;
  }

  if (!profile) {
    return (
      <View style={[styles.container, { justifyContent: "center" }]}>
        <ErrorBanner message={error} />
        <Text style={{ color: colors.muted, textAlign: "center" }}>Loading…</Text>
      </View>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg, flex: 1 }} contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        {onBack ? (
          <Text style={styles.backLink} onPress={onBack}>
            ‹ Back
          </Text>
        ) : (
          <View />
        )}
        <Pressable style={styles.settingsBtn} onPress={openSettings}>
          <Ionicons name="settings-outline" size={18} color={colors.text} />
          <Text style={styles.settingsText}>Settings</Text>
        </Pressable>
      </View>
      <View style={styles.headerRow}>
        <Pressable onPress={changeAvatar}>
          <Avatar user={profile.user} size={84} />
          <Text style={styles.changePhoto}>edit</Text>
        </Pressable>
        <Stats profile={profile} />
      </View>
      <Text style={styles.name}>{profile.user.name || profile.user.handle}</Text>
      <Text style={styles.accountType}>
        {profile.user.accountType === "brand"
          ? "Brand"
          : profile.user.accountType === "both"
          ? "Influencer + Brand"
          : "Influencer"}
      </Text>

      {editing ? (
        <View style={{ marginTop: 12 }}>
          <Input
            label="Bio"
            value={bio}
            onChangeText={setBio}
            multiline
            autoCapitalize="sentences"
            placeholder="Tell clients what you do…"
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button title="Save" onPress={saveProfile} busy={busy} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Cancel" onPress={() => setEditing(false)} variant="secondary" />
            </View>
          </View>
        </View>
      ) : (
        <>
          {!!profile.user.bio && <Text style={styles.bio}>{profile.user.bio}</Text>}
          <Text style={styles.editLink} onPress={() => setEditing(true)}>
            {profile.user.bio ? "Edit bio" : "Add a bio"}
          </Text>
        </>
      )}

      <Pressable onPress={onOpenWallet}>
        <Card style={{ marginTop: 16 }}>
          <Text style={{ color: colors.muted, fontSize: 13 }}>OC wallet</Text>
          <Text style={{ color: colors.accent, fontSize: 24, fontWeight: "900", marginTop: 2 }}>
            {money(wallet)}
          </Text>
          <Text style={{ color: colors.accent, fontSize: 12, marginTop: 6 }}>Tap to open wallet →</Text>
        </Card>
      </Pressable>

      <ErrorBanner message={error} />

      <View style={{ marginBottom: 6, marginTop: 16 }}>
        <Button title="+ Share your work" onPress={startPost} busy={busy} />
      </View>

      <PostGrid posts={profile.posts} onDelete={deletePost} />

      <Text style={styles.logout} onPress={logout}>
        Log out
      </Text>

      <Modal visible={!!newPost} transparent animationType="slide" onRequestClose={() => setNewPost(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { paddingBottom: 24 + insets.bottom }]}>
            <Text style={styles.modalTitle}>New post</Text>
            {newPost && <Image source={{ uri: newPost.imageBase64 }} style={styles.preview} />}
            <TextInput
              style={styles.captionInput}
              placeholder="Write a caption…"
              placeholderTextColor={colors.muted}
              value={newPost?.caption ?? ""}
              onChangeText={(caption) => setNewPost((p) => (p ? { ...p, caption } : p))}
              multiline
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Button title="Share" onPress={sharePost} busy={busy} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Cancel" onPress={() => setNewPost(null)} variant="secondary" />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={settingsOpen} transparent animationType="slide" onRequestClose={() => setSettingsOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { paddingBottom: 24 + insets.bottom }]}>
            <Text style={styles.modalTitle}>Settings</Text>
            <Input
              label="Display name"
              value={displayName}
              onChangeText={setDisplayName}
              autoCapitalize="words"
              autoCorrect={false}
              placeholder="Kenan Reese"
            />
            <Input
              label="Public username"
              value={publicUsername}
              onChangeText={(value) => setPublicUsername(value.replace(/\s+/g, "").toLowerCase().replace(/^@+/, ""))}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="your.public-name"
            />
            <Input
              label="Bio"
              value={bio}
              onChangeText={setBio}
              multiline
              autoCapitalize="sentences"
              placeholder="Tell clients what you do…"
            />
            <Text style={styles.label}>Account type</Text>
            <View style={styles.typeRow}>
              <Button
                title="Influencer"
                onPress={() => setAccountType("influencer")}
                variant={accountType === "influencer" ? "primary" : "secondary"}
              />
              <Button
                title="Brand"
                onPress={() => setAccountType("brand")}
                variant={accountType === "brand" ? "primary" : "secondary"}
              />
              <Button
                title="Both"
                onPress={() => setAccountType("both")}
                variant={accountType === "both" ? "primary" : "secondary"}
              />
            </View>
            <Text style={styles.settingsHint}>Shown as @{publicUsername || "username"} and never as your email.</Text>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
              <View style={{ flex: 1 }}>
                <Button title="Save profile" onPress={savePublicUsername} busy={busy} />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title="Cancel"
                  onPress={() => {
                    setPublicUsername((profile.user.handle ?? "").replace(/^@+/, ""));
                    setDisplayName(profile.user.name ?? "");
                    setBio(profile.user.bio ?? "");
                    setAccountType((profile.user.accountType as "influencer" | "brand" | "both") ?? "influencer");
                    setCurrentPassword("");
                    setNewPassword("");
                    setSettingsOpen(false);
                  }}
                  variant="secondary"
                />
              </View>
            </View>

            <View style={styles.settingsDivider} />
            <Text style={styles.sectionTitle}>Payment settings</Text>
            <Text style={styles.settingsHint}>
              Add cards for purchases and escrow funding. Withdrawals/cash-outs cannot be sent to a credit card.
            </Text>
            <View style={{ marginTop: 10, gap: 8 }}>
              <Button
                title="Add debit card for purchases"
                onPress={() => addPurchaseCard("debit")}
                variant="secondary"
                busy={paymentBusy}
              />
              <Button
                title="Add credit card for purchases"
                onPress={() => addPurchaseCard("credit")}
                variant="secondary"
                busy={paymentBusy}
              />
              <Button
                title={
                  payoutStatus?.payoutsEnabled
                    ? "Manage payout account (push payouts)"
                    : "Set up payout account (push payouts)"
                }
                onPress={setUpPayouts}
                variant="secondary"
                busy={busy || paymentBusy}
              />
            </View>
            <Text style={[styles.settingsHint, { marginTop: 8 }]}>
              Payout status: {payoutStatus?.payoutsEnabled ? "Ready" : "Not set up"}
            </Text>
            <Text style={[styles.settingsHint, { marginTop: 4 }]}>
              Saved methods: {paymentMethodsLabel()}
            </Text>

            <View style={styles.settingsDivider} />
            <Input
              label="Current password"
              value={currentPassword}
              onChangeText={setCurrentPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Enter current password"
            />
            <Input
              label="New password"
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="At least 8 characters"
            />
            <Button title="Reset password" onPress={resetPassword} busy={busy} />

            <View style={{ marginTop: 10 }}>
              <Button
                title="Log out"
                onPress={logout}
                variant="danger"
              />
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

export function UserProfileScreen({
  token,
  userId,
  onBack,
  onMessage,
  onBook,
}: {
  token: string;
  userId: string;
  onBack: () => void;
  onMessage: (user: PublicUser) => void;
  onBook: (email: string) => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setProfile(await api.profile(token, userId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this profile.");
    }
  }, [token, userId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function toggleFollow() {
    if (!profile) return;
    try {
      const updated = profile.isFollowing
        ? await api.unfollow(token, userId)
        : await api.follow(token, userId);
      setProfile(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update follow.");
    }
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg, flex: 1 }} contentContainerStyle={styles.container}>
      <Text style={styles.back} onPress={onBack}>
        ‹ Back
      </Text>
      <ErrorBanner message={error} />
      {profile && (
        <>
          <View style={styles.headerRow}>
            <Avatar user={profile.user} size={84} />
            <Stats profile={profile} />
          </View>
          <Text style={styles.name}>@{profile.user.handle}</Text>
          {!!profile.user.bio && <Text style={styles.bio}>{profile.user.bio}</Text>}

          {!profile.isMe && (
            <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
              <View style={{ flex: 1 }}>
                <Button
                  title={profile.isFollowing ? "Following" : "Follow"}
                  onPress={toggleFollow}
                  variant={profile.isFollowing ? "secondary" : "primary"}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Message" onPress={() => onMessage(profile.user)} variant="secondary" />
              </View>
            </View>
          )}
          {!profile.isMe && (
            <View style={{ marginTop: 10 }}>
              <Button title="Request Collab" onPress={() => onBook(profile.user.email)} />
            </View>
          )}

          <PostGrid posts={profile.posts} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 150, paddingTop: 60 },
  topRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 12 },
  back: { color: colors.accent, fontSize: 16, marginBottom: 12 },
  backLink: { color: colors.accent, fontSize: 16 },
  settingsBtn: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  settingsText: { color: colors.text, fontSize: 12, fontWeight: "700" },
  headerRow: { alignItems: "center", flexDirection: "row", gap: 20 },
  changePhoto: { color: colors.accent, fontSize: 12, marginTop: 4, textAlign: "center" },
  stats: { flex: 1, flexDirection: "row", justifyContent: "space-around" },
  stat: { alignItems: "center" },
  statNum: { color: colors.text, fontSize: 18, fontWeight: "800" },
  statLabel: { color: colors.muted, fontSize: 12, marginTop: 2 },
  name: { color: colors.text, fontSize: 20, fontWeight: "800", marginTop: 12 },
  accountType: { color: colors.muted, fontSize: 12, marginTop: 2, textTransform: "uppercase", letterSpacing: 0.6 },
  bio: { color: colors.text, fontSize: 14, lineHeight: 20, marginTop: 8 },
  editLink: { color: colors.accent, fontSize: 14, marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 16 },
  gridImage: {
    backgroundColor: colors.card,
    borderRadius: 6,
    height: (GRID_W - 8) / 3,
    width: (GRID_W - 8) / 3,
  },
  logout: { color: colors.danger, marginTop: 28, textAlign: "center" },
  modalBackdrop: {
    backgroundColor: "rgba(0,0,0,0.85)",
    flex: 1,
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
  },
  modalTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 14 },
  label: { color: colors.muted, fontSize: 13, marginBottom: 8 },
  settingsHint: { color: colors.muted, fontSize: 12, marginTop: -4 },
  typeRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: "800", marginBottom: 6 },
  settingsDivider: { borderTopColor: colors.border, borderTopWidth: 1, marginVertical: 14 },
  preview: { aspectRatio: 1, borderRadius: 12, marginBottom: 12, width: "100%" },
  captionInput: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: 15,
    marginBottom: 14,
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
});
