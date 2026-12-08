import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, money, type User, type WalletTransaction } from "../api";
import { Button, Card, ErrorBanner } from "../components";
import { colors } from "../theme";

type WalletAction = "add" | "withdraw";

function TxRow({ tx }: { tx: WalletTransaction }) {
  const isAdd = tx.type === "add";
  return (
    <View style={styles.txRow}>
      <View>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: "700" }}>
          {isAdd ? "Add funds" : "Withdraw funds"}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{new Date(tx.createdAt).toLocaleString()}</Text>
      </View>
      <Text style={{ color: isAdd ? colors.accent : colors.text, fontSize: 14, fontWeight: "800" }}>
        {isAdd ? "+" : "-"}
        {money(tx.amountCents)}
      </Text>
    </View>
  );
}

function WalletAmountModal({
  visible,
  action,
  busy,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  action: WalletAction;
  busy: boolean;
  onClose: () => void;
  onSubmit: (amountDollars: number) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const [amount, setAmount] = useState("");

  useEffect(() => {
    if (visible) setAmount("");
  }, [visible, action]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={[styles.modalCard, { paddingBottom: 18 + insets.bottom }]}>
          <Text style={styles.modalTitle}>{action === "add" ? "Add funds" : "Withdraw funds"}</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            placeholder="Amount in dollars"
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
            style={styles.amountInput}
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button
                title={action === "add" ? "Add" : "Withdraw"}
                busy={busy}
                onPress={async () => {
                  const dollars = Number(amount);
                  await onSubmit(dollars);
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Cancel" variant="secondary" onPress={onClose} />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function WalletScreen({
  token,
  me,
  onUserUpdated,
  onOpenTransactions,
}: {
  token: string;
  me: User;
  onUserUpdated: (user: User) => void;
  onOpenTransactions: () => void;
}) {
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<WalletAction | null>(null);

  const preview = useMemo(() => transactions.slice(0, 4), [transactions]);

  const refresh = useCallback(async () => {
    try {
      const [meRes, txRes] = await Promise.all([api.me(token), api.walletTransactions(token, 30)]);
      onUserUpdated(meRes.user);
      setTransactions(txRes.transactions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load wallet.");
    }
  }, [token, onUserUpdated]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function submit(actionType: WalletAction, dollars: number) {
    if (!Number.isFinite(dollars) || dollars <= 0) {
      setError("Enter an amount greater than 0.");
      return;
    }
    const amountCents = Math.round(dollars * 100);
    setBusy(true);
    try {
      const res =
        actionType === "add"
          ? await api.walletAdd(token, amountCents)
          : await api.walletWithdraw(token, amountCents);
      onUserUpdated(res.user);
      setAction(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update wallet.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={{ backgroundColor: colors.bg, flex: 1 }} contentContainerStyle={styles.container}>
      <Text style={styles.title}>Wallet</Text>
      <Text style={styles.subtitle}>Manage your OC wallet balance and recent activity.</Text>
      <ErrorBanner message={error} />

      <Card>
        <Text style={{ color: colors.muted, fontSize: 13 }}>OC wallet balance</Text>
        <Text style={{ color: colors.accent, fontSize: 30, fontWeight: "900", marginTop: 4 }}>
          {money(me.balanceCents)}
        </Text>
      </Card>

      <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
        <View style={{ flex: 1 }}>
          <Button title="Add funds" onPress={() => setAction("add")} busy={busy} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Withdraw funds" onPress={() => setAction("withdraw")} variant="secondary" busy={busy} />
        </View>
      </View>

      <Pressable onPress={onOpenTransactions}>
        <Card style={{ marginTop: 16 }}>
          <View style={styles.txHeader}>
            <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>Recent transactions</Text>
            <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>View all</Text>
          </View>
          {preview.length === 0 ? (
            <Text style={{ color: colors.muted, fontSize: 13 }}>No wallet transactions yet.</Text>
          ) : (
            preview.map((tx) => <TxRow key={tx.id} tx={tx} />)
          )}
        </Card>
      </Pressable>

      {action && (
        <WalletAmountModal
          visible
          action={action}
          busy={busy}
          onClose={() => setAction(null)}
          onSubmit={(amount) => submit(action, amount)}
        />
      )}
    </ScrollView>
  );
}

export function WalletTransactionsScreen({ token, onBack }: { token: string; onBack: () => void }) {
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { transactions } = await api.walletTransactions(token, 200);
      setTransactions(transactions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load transactions.");
    }
  }, [token]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <ScrollView style={{ backgroundColor: colors.bg, flex: 1 }} contentContainerStyle={styles.container}>
      <Text style={styles.back} onPress={onBack}>
        ‹ Back
      </Text>
      <Text style={styles.title}>Transactions</Text>
      <ErrorBanner message={error} />
      <Card style={{ marginTop: 10 }}>
        {transactions.length === 0 ? (
          <Text style={{ color: colors.muted, fontSize: 13 }}>No transactions yet.</Text>
        ) : (
          transactions.map((tx) => <TxRow key={tx.id} tx={tx} />)
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 150, paddingTop: 60 },
  title: { color: colors.text, fontSize: 28, fontWeight: "900" },
  subtitle: { color: colors.muted, fontSize: 14, marginBottom: 12, marginTop: 4 },
  txHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 10 },
  txRow: {
    alignItems: "center",
    borderTopColor: colors.border,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
  },
  modalBackdrop: { alignItems: "center", backgroundColor: "rgba(0,0,0,0.82)", flex: 1, justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    width: "100%",
  },
  modalTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 10 },
  amountInput: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderRadius: 10,
    borderWidth: 1,
    color: colors.text,
    fontSize: 16,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  back: { color: colors.accent, fontSize: 16, marginBottom: 12 },
});
