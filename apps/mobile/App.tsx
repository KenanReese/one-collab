import React, { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { StripeProvider } from "@stripe/stripe-react-native";
import { api, session, type Collab, type PaymentsConfig } from "./src/api";
import { colors } from "./src/theme";
import { AuthScreen } from "./src/screens/AuthScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { NewCollabScreen } from "./src/screens/NewCollabScreen";
import { CollabDetailScreen } from "./src/screens/CollabDetailScreen";
import { ScanScreen } from "./src/screens/ScanScreen";

type Route =
  | { name: "home" }
  | { name: "new" }
  | { name: "detail"; collabId: string }
  | { name: "scan"; collab: Collab };

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [booted, setBooted] = useState(false);
  const [route, setRoute] = useState<Route>({ name: "home" });
  const [payConfig, setPayConfig] = useState<PaymentsConfig | null>(null);

  useEffect(() => {
    Promise.all([session.load(), api.paymentsConfig().catch(() => null)]).then(([stored, config]) => {
      setToken(stored);
      setPayConfig(config);
      setBooted(true);
    });
  }, []);

  if (!booted) {
    return (
      <View style={{ alignItems: "center", backgroundColor: colors.bg, flex: 1, justifyContent: "center" }}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  const content = !token ? (
    <>
      <StatusBar style="light" />
      <AuthScreen
        onSignedIn={(t) => {
          setToken(t);
          setRoute({ name: "home" });
        }}
      />
    </>
  ) : (
    <View style={{ backgroundColor: colors.bg, flex: 1 }}>
      <StatusBar style="light" />
      {route.name === "home" && (
        <HomeScreen
          token={token}
          onOpenCollab={(collabId) => setRoute({ name: "detail", collabId })}
          onNewCollab={() => setRoute({ name: "new" })}
          onSignedOut={() => setToken(null)}
        />
      )}
      {route.name === "new" && (
        <NewCollabScreen
          token={token}
          onCreated={(collabId) => setRoute({ name: "detail", collabId })}
          onBack={() => setRoute({ name: "home" })}
        />
      )}
      {route.name === "detail" && (
        <CollabDetailScreen
          token={token}
          collabId={route.collabId}
          onBack={() => setRoute({ name: "home" })}
          onScan={(collab) => setRoute({ name: "scan", collab })}
        />
      )}
      {route.name === "scan" && (
        <ScanScreen
          token={token}
          collab={route.collab}
          onDone={(updated) => setRoute({ name: "detail", collabId: updated.id })}
          onBack={() => setRoute({ name: "detail", collabId: route.collab.id })}
        />
      )}
    </View>
  );

  // Card entry stays fully in-app via Stripe's PaymentSheet when real payments are configured.
  if (payConfig?.provider === "stripe" && payConfig.publishableKey) {
    return (
      <StripeProvider publishableKey={payConfig.publishableKey} merchantIdentifier="merchant.com.onecollab">
        {content}
      </StripeProvider>
    );
  }
  return content;
}
